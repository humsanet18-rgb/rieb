import { tr } from '../../app/i18n';
import { toSVG } from '../../engines/export/svg-export';
import { bboxOf } from '../../engines/geometry-engine/geometry';
import type { BuildResult } from '../../engines/geometry-engine/parts';
import { saveFile } from '../../services/download';
import { startJob, type RunningJob } from '../../services/engine-client';
import { ask } from '../../stores/confirm-store';
import { commit, flushSave, projectStore } from '../../stores/project-store';
import { Store } from '../../stores/store';
import { closeModal, go, toast } from '../../stores/ui-store';
import type { Polygon } from '../../types/geometry';
import { newId } from '../nesting/model';
import { textToRings, type ConvertInput } from './convert';
import { markRecent } from './font-prefs';
import { summarise, textDesign, type TextSummary } from './geometry';
import { MAX_PRESETS, readPresets, validPreset, writePresets, type TextPreset } from './presets';
import { glyphAfterFontChange, glyphForFont, referenceRatio, TextRenderError, type FontChoice, type TextRenderCode, type TextRenderResult } from './render';
import { loadFont, MAX_CHARS, MAX_HEIGHT, MIN_HEIGHT, textStore } from './text-store';

export interface TextRow {
  id: string; text: string; presetId: string;
  /** This row's own font and reference height, over its style's; the style itself is not changed. */
  fontId?: string; refHeight?: number;
}

export interface RowResult { key: string; render: TextRenderResult; built: BuildResult; summary: TextSummary }
export interface RowError { key: string; code: TextRenderCode; detail: string }

/** Everything here but the styles lives in memory only, so a job can never come back after a reload. */
export interface BatchState {
  presets: TextPreset[];
  rows: TextRow[];
  /** By row id. A result counts only while its key still matches the row; read them through `viewRow`. */
  results: Record<string, RowResult>;
  errors: Record<string, RowError>;
  /** `n` of `total` is the row being converted; `done` of `lines` is the progress inside it. */
  busy: { n: number; total: number; stage: 'render' | 'build'; done: number; lines: number } | null;
  /** Reference glyph height over font size for the live preview, or why it could not be measured. */
  ratios: Record<string, number | TextRenderCode>;
  /** Counts clean starts, for whatever prepares a new job. */
  job: number;
}

const newRow = (presetId: string): TextRow => ({ id: newId('row'), text: '', presetId });

function freshState(): BatchState {
  const presets = readPresets();
  return { presets, rows: [newRow(presets[0].id)], results: {}, errors: {}, busy: null, ratios: {}, job: 0 };
}

export const batchStore = new Store<BatchState>(freshState());

export const glyphOf = (p: TextPreset): string => p.refGlyph.trim();
export const ratioKey = (fontId: string, glyph: string): string => `${fontId}\n${glyph}`;

/** What a row's outlines are made from: its text and the style's values, not the style's name or id. */
export const rowKey = (text: string, p: TextPreset): string => JSON.stringify([text, p.fontId, glyphOf(p), p.refHeight, p.align, p.lineGap]);

export type RowProblem = 'long' | 'preset' | 'font';

export interface RowView {
  row: TextRow;
  font: FontChoice | null;
  /** Null while a problem stops the row from being converted. */
  key: string | null;
  problem: RowProblem | null;
  /** The row's style with its own font and size, if it has any. */
  preset: TextPreset | null;
  /** Only ever a result or error for the row as it is now. */
  result: RowResult | null;
  error: RowError | null;
}

/** The style as this row uses it: the row's own font and size, where it has them, over the style's. */
export function rowStyle(row: TextRow, presets: TextPreset[]): TextPreset | null {
  const p = presets.find(x => x.id === row.presetId);
  return p ? { ...p, fontId: row.fontId ?? p.fontId, refHeight: row.refHeight ?? p.refHeight } : null;
}

export function viewRow(row: TextRow, s: BatchState, fonts: FontChoice[]): RowView {
  const style = rowStyle(row, s.presets);
  const font = (style && fonts.find(f => f.id === style.fontId)) ?? null;
  // A row set in an English font measures H where its style measures ក.
  const preset = style && font ? { ...style, refGlyph: glyphForFont(font, style.refGlyph) } : style;
  const problem: RowProblem | null = row.text.length > MAX_CHARS ? 'long' : !preset ? 'preset' : !font ? 'font' : null;
  const key = problem || !preset ? null : rowKey(row.text, preset);
  const result = s.results[row.id], error = s.errors[row.id];
  return { row, preset, font, key, problem, result: key && result?.key === key ? result : null, error: key && error?.key === key ? error : null };
}

/** The rows with something typed in them; a blank row is ignored, not an error. */
export const typedViews = (s: BatchState, fonts: FontChoice[]): RowView[] =>
  s.rows.filter(r => r.text.trim()).map(r => viewRow(r, s, fonts));

const currentViews = (): RowView[] => typedViews(batchStore.get(), textStore.get().fonts);

/** Every typed row can be converted as it stands, so no row is ever left behind without anyone noticing. */
export const rowsReady = (): boolean => { const views = currentViews(); return views.length > 0 && views.every(v => !v.problem); };

export const rowInput = (row: TextRow, preset: TextPreset, font: FontChoice): ConvertInput => ({
  text: row.text, font, refGlyph: glyphOf(preset), refHeight: preset.refHeight, align: preset.align, lineGap: preset.lineGap, tracking: 0
});

export const hasBlockingCheck = (r: RowResult): boolean => r.summary.checks.some(c => c.severity === 'error');

/** Adding is all or nothing, so a row can never be left out of a job without anyone noticing. */
export const canAddAll = (views: RowView[]): boolean => views.length > 0 && views.every(v => !!v.result && !hasBlockingCheck(v.result));

export const canConvert = (v: RowView): boolean => !v.problem && !v.result;

export type BatchStage = 'type' | 'convert' | 'review';
export function batchStage(views: RowView[]): BatchStage {
  if (!views.length) return 'type';
  // A row that failed needs fixing rather than another try, so it does not hold the review back.
  if (views.some(v => canConvert(v) && !v.error)) return 'convert';
  return views.some(v => v.result) ? 'review' : 'convert';
}

/** Converted outlines not added yet are the one thing closing the window would lose. */
export const hasUnaddedResults = (): boolean => currentViews().some(v => v.result);

/** Rows are never stored, so leaving the page would lose anything typed in them. Rows clear once they are converted. */
export const hasTypedRows = (): boolean => batchStore.get().rows.some(r => r.text.trim() !== '');

/* ---------- rows ---------- */

const SEEDED_ROWS = 4;

/** Opens an untouched job with a row for each style, so the kinds of text it can hold are there to type in. */
export function seedRows(): void {
  const s = batchStore.get(), [first, ...rest] = s.rows;
  if (rest.length || first.text) return;
  // The first row stays the same box, so typing in it is not interrupted.
  batchStore.patch({ rows: s.presets.slice(0, SEEDED_ROWS).map((p, i) => (i ? newRow(p.id) : { ...first, presetId: p.id })) });
}

/** Adds a row in the style, font and size of the row above it; returns its id. */
export function addRow(): string {
  const s = batchStore.get(), last = s.rows[s.rows.length - 1];
  const row = last && s.presets.some(p => p.id === last.presetId) ? { ...last, id: newId('row'), text: '' } : newRow(s.presets[0].id);
  batchStore.patch({ rows: [...s.rows, row] });
  return row.id;
}

/** Choosing a style takes its font and size as well. A size out of range is ignored. */
export function editRow(id: string, part: Partial<Omit<TextRow, 'id'>>): void {
  if (part.refHeight !== undefined && !(part.refHeight >= MIN_HEIGHT && part.refHeight <= MAX_HEIGHT)) return;
  if (part.fontId) markRecent(part.fontId);
  const s = batchStore.get();
  batchStore.patch({
    rows: s.rows.map(r => (r.id !== id ? r : { ...(part.presetId !== undefined ? { id: r.id, text: r.text, presetId: r.presetId } : r), ...part }))
  });
}

function without<T>(map: Record<string, T>, id: string): Record<string, T> {
  const { [id]: _, ...rest } = map;
  return rest;
}

export function removeRow(id: string): void {
  const s = batchStore.get();
  // There is always a row to type in.
  const rows = s.rows.length > 1 ? s.rows.filter(r => r.id !== id) : [newRow(s.rows[0].presetId)];
  batchStore.patch({ rows, results: without(s.results, id), errors: without(s.errors, id) });
}

/* ---------- starting over ---------- */

/** Bumped whenever running work must stop; a conversion that sees another number drops what it was doing. */
let run = 0;
let job: RunningJob<BuildResult> | null = null;

function stopRun(): void {
  run++;
  job?.cancel();
  job = null;
}

export function stopConversion(): void {
  stopRun();
  batchStore.patch({ busy: null });
}

/** A clean job: no rows, results or errors. The styles stay. */
export function resetBatch(): void {
  stopRun();
  const s = batchStore.get();
  batchStore.patch({ rows: [newRow(s.presets[0].id)], results: {}, errors: {}, busy: null, ratios: {}, job: s.job + 1 });
}

/** Resolves to whether the job was cleared. */
export async function newJob(): Promise<boolean> {
  if (currentViews().length && !await ask({ title: tr('text.newJob.title'), body: tr('text.newJob.body'), action: tr('text.newJob.action'), danger: true })) return false;
  resetBatch();
  return true;
}

/* ---------- converting ---------- */

const patchBusy = (part: Partial<NonNullable<BatchState['busy']>>): void => {
  const { busy } = batchStore.get();
  if (busy) batchStore.patch({ busy: { ...busy, ...part } });
};

/** Keeps what a row's conversion gave, unless the row changed or went away in the meantime. */
function storeOutcome(id: string, key: string, outcome: { result: RowResult } | { error: RowError }): void {
  const s = batchStore.get(), row = s.rows.find(r => r.id === id);
  if (!row || viewRow(row, s, textStore.get().fonts).key !== key) return;
  batchStore.patch('result' in outcome
    ? { results: { ...s.results, [id]: outcome.result }, errors: without(s.errors, id) }
    : { errors: { ...s.errors, [id]: outcome.error }, results: without(s.results, id) });
}

async function convertRow(v: RowView, me: number): Promise<void> {
  const { row, preset, font, key } = v;
  if (!preset || !font || !key) return;
  try {
    const render = await textToRings(rowInput(row, preset, font), (done, lines) => { if (me === run) patchBusy({ done, lines }); });
    if (me !== run) return;
    patchBusy({ stage: 'build' });
    const running = job = startJob({ kind: 'parts', polys: render.rings });
    const built = await running.promise;
    if (me !== run) return;
    job = null;
    const st = projectStore.get().project.settings;
    storeOutcome(row.id, key, { result: { key, render, built, summary: summarise(built, { w: st.sheetW, h: st.sheetH, margin: st.margin }) } });
  } catch (e) {
    if (me !== run) return;
    job = null;
    storeOutcome(row.id, key, { error: { key, code: e instanceof TextRenderError ? e.code : 'blank', detail: e instanceof TextRenderError ? e.detail : '' } });
    if (!(e instanceof TextRenderError)) toast(tr('toast.failed', { why: e instanceof Error ? e.message : String(e) }), true);
  }
}

/**
 * Converts the rows that need it, one at a time: drawing is heavy on the canvas, and each row may wait on its own font.
 * Rows already converted and unchanged are kept. Each row is read again when its turn comes, so edits made while
 * waiting are the text that gets converted.
 */
export async function convertAll(): Promise<void> {
  if (batchStore.get().busy) return;
  const ids = currentViews().filter(canConvert).map(v => v.row.id);
  if (!ids.length) return;
  const me = ++run;
  for (let i = 0; i < ids.length; i++) {
    const s = batchStore.get(), row = s.rows.find(r => r.id === ids[i]);
    const v = row && row.text.trim() ? viewRow(row, s, textStore.get().fonts) : null;
    if (!v || !canConvert(v)) continue;
    batchStore.patch({ busy: { n: i + 1, total: ids.length, stage: 'render', done: 0, lines: 1 } });
    await convertRow(v, me);
    if (me !== run) return;
  }
  batchStore.patch({ busy: null });
}

/* ---------- adding ---------- */

/** One undo step takes the whole batch back out. Does nothing unless every typed row has a valid result. */
export function addAllToProject(): boolean {
  const s = batchStore.get(), views = currentViews();
  if (s.busy || !canAddAll(views)) return false;
  const designs = views.map(v => textDesign(v.row.text, v.font!.label, v.result!.built, v.result!.render.rings.length));
  commit(p => ({ ...p, designs: [...p.designs, ...designs] }));
  // The rows are cleared next, so the outlines are written now rather than after the typing delay.
  void flushSave();
  resetBatch();
  toast(designs.length === 1 ? tr('text.added', { name: designs[0].name }) : tr('text.addedAll', { n: designs.length }));
  closeModal();
  go('nest');
  return true;
}

/* ---------- SVG ---------- */

/** Between rows stacked in one file or on the page. */
export const ROW_GAP_MM = 20;

function saveSvg(name: string, results: RowResult[]): void {
  let y = 0, width = 0;
  const items = results.flatMap(r => {
    const box = bboxOf(r.built.parts.flatMap(p => p.outers).flat());
    const dy = y - box.y0;
    const move = (rings: Polygon[]): Polygon[] => rings.map(ring => ring.map(([px, py]) => [px, +(py + dy).toFixed(3)]));
    y += box.y1 - box.y0 + ROW_GAP_MM;
    width = Math.max(width, box.x1);
    return r.built.parts.map(p => ({ outers: move(p.outers), holes: move(p.holes), area: p.area }));
  });
  saveFile(name, toSVG(items, Math.ceil(width) + 1, Math.ceil(y - ROW_GAP_MM) + 1, null), 'image/svg+xml');
  toast(tr('toast.saved', { name }));
}

export function downloadRowSvg(id: string): void {
  const v = currentViews().find(x => x.row.id === id);
  if (v?.result && v.preset) saveSvg(`khmer-text-${v.preset.refHeight}mm.svg`, [v.result]);
}

/** All rows stacked in one file, in the order they are listed. */
export function downloadAllSvg(): void {
  const results = currentViews().map(v => v.result);
  if (results.length && results.every(r => !!r)) saveSvg('khmer-text-all.svg', results as RowResult[]);
}

/* ---------- live preview ---------- */

const measuring = new Set<string>();

/** Measures each typed row's reference glyph for the live preview. Cached per font and glyph until the next job. */
export async function measureRatios(): Promise<void> {
  for (const v of currentViews()) {
    if (!v.font || !v.preset) continue;
    const key = ratioKey(v.font.id, glyphOf(v.preset));
    if (batchStore.get().ratios[key] !== undefined || measuring.has(key)) continue;
    measuring.add(key);
    let value: number | TextRenderCode;
    try { value = await referenceRatio(v.font, glyphOf(v.preset)); }
    catch (e) { value = e instanceof TextRenderError ? e.code : 'font-bad'; }
    measuring.delete(key);
    batchStore.patch({ ratios: { ...batchStore.get().ratios, [key]: value } });
  }
}

/* ---------- styles ---------- */

function setPresets(presets: TextPreset[]): void {
  batchStore.patch({ presets });
  writePresets(presets);
}

/** A new style starts as a copy of the last one. Returns its id, or null at the limit. */
export function addPreset(): string | null {
  const { presets } = batchStore.get();
  if (presets.length >= MAX_PRESETS) return null;
  const preset: TextPreset = { ...presets[presets.length - 1], id: newId('preset'), name: tr('text.preset.new', { n: presets.length + 1 }) };
  setPresets([...presets, preset]);
  return preset.id;
}

/** Applies a change to a style, unless it would make the style invalid. */
export function editPreset(id: string, part: Partial<Omit<TextPreset, 'id'>>): boolean {
  const { presets } = batchStore.get(), current = presets.find(p => p.id === id);
  if (!current) return false;
  const next = { ...current, ...part };
  if (part.fontId && part.fontId !== current.fontId && part.refGlyph === undefined) {
    const fonts = textStore.get().fonts;
    next.refGlyph = glyphAfterFontChange(fonts.find(f => f.id === current.fontId), fonts.find(f => f.id === part.fontId), current.refGlyph);
  }
  if (!validPreset(next)) return false;
  if (part.fontId && part.fontId !== current.fontId) markRecent(part.fontId);
  setPresets(presets.map(p => (p.id === id ? next : p)));
  return true;
}

/** The last style cannot be deleted. Rows using a deleted style keep no style until one is chosen; they are not moved to another. */
export function deletePreset(id: string): void {
  const { presets } = batchStore.get();
  if (presets.length > 1) setPresets(presets.filter(p => p.id !== id));
}

export function movePreset(id: string, by: -1 | 1): void {
  const presets = [...batchStore.get().presets], i = presets.findIndex(p => p.id === id), j = i + by;
  if (i < 0 || j < 0 || j >= presets.length) return;
  [presets[i], presets[j]] = [presets[j], presets[i]];
  setPresets(presets);
}

/** Loads a font file and gives it to this style. Other tools keep the font they had. */
export async function loadFontForPreset(id: string, file: File): Promise<void> {
  const font = await loadFont(file);
  if (font) editPreset(id, { fontId: font.id });
}
