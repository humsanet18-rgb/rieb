import { tr } from '../../app/i18n';
import { bboxOf } from '../../engines/geometry-engine/geometry';
import { buildParts } from '../../engines/geometry-engine/parts';
import type { OutlineResult } from '../../engines/text-engine/outline';
import { findTop, pathItem, toPolygons, transformItem, translate, updateItems } from '../../engines/vector-engine/document';
import { DEFAULT_STYLE, type PathItem, type Subpath, type TextSource } from '../../engines/vector-engine/types';
import { flushSave, isCurrent, sessionToken } from '../../stores/project-store';
import { Store } from '../../stores/store';
import { go, showPanel, toast, uiStore } from '../../stores/ui-store';
import type { Point, Polygon } from '../../types/geometry';
import { batchStore, canAddAll, convertAll, glyphOf, resetBatch, ROW_GAP_MM, rowInput, rowsReady, typedViews, type RowView } from '../text/batch-store';
import { glyphPolygons, shapeOutlines, textToRings } from '../text/convert';
import { canOutline } from '../text/outline-fonts';
import type { TextAlign } from '../text/presets';
import { TextRenderError, type TextRenderCode } from '../text/render';
import { editText, fontOf, inputKey, MAX_HEIGHT, MIN_HEIGHT, textProblems, textStore, type TextDraft } from '../text/text-store';
import { addItem, addToPage, currentDoc, editDoc } from './actions';
import { designStore } from './design-store';

/** A field of the Text tool's panel, for the toolbox buttons that jump straight to one. */
export type TextField = 'text' | 'font' | 'glyph' | 'height' | 'align' | 'spacing';

export interface TextToolState {
  /** Page position of the text's top-left corner, mm. */
  at: Point;
  /** The shaped outlines for the current inputs, drawn live on the canvas. */
  preview: { key: string; result: OutlineResult } | null;
  /** 'traced': this font has no readable file, so there is no live outline preview. */
  status: 'idle' | 'loading' | 'ready' | 'traced' | 'error';
  error: TextRenderCode | null;
  detail: string;
  /** Text curves being changed; converting replaces them in place. */
  editing: string | null;
  focus: { field: TextField; n: number } | null;
  busy: boolean;
  /** Several kinds of text in rows, rather than one text. A preference, kept on this device; the rows themselves never are. */
  many: boolean;
  /** Each row's shaped outlines, by row id, drawn live on the canvas; null when the row could not be shaped. */
  rowPreviews: Record<string, { key: string; result: OutlineResult | null }>;
}

const ROWS_PREF = 'rieb-snor.text-tool-rows';

function readRowsPref(): boolean {
  try { return localStorage.getItem(ROWS_PREF) === '1'; } catch { return false; }
}

export const textTool = new Store<TextToolState>({
  at: [20, 20], preview: null, status: 'idle', error: null, detail: '', editing: null, focus: null, busy: false, many: readRowsPref(), rowPreviews: {}
});

/** The text curves being changed, if they are still on the page. */
export const editedItem = (s: TextToolState): string | null => (s.editing && findTop(currentDoc(), s.editing) ? s.editing : null);

/** Text curves being changed are one text, so they always use the one-text form. */
export const usingRows = (s: TextToolState): boolean => s.many && !editedItem(s);

export function setTextRows(many: boolean): void {
  // A field asked for earlier must not take the focus away from the choice just made.
  textTool.patch({ many, focus: null });
  try { localStorage.setItem(ROWS_PREF, many ? '1' : '0'); } catch { /* only a convenience */ }
}

/** Opens the Text tool, optionally with one field focused. */
export function startTextTool(field?: TextField): void {
  if (uiStore.get().section !== 'design') go('design');
  designStore.patch({ tool: 'text', panel: null, menu: null });
  showPanel(true);
  if (field) textTool.patch({ focus: { field, n: (textTool.get().focus?.n ?? 0) + 1 } });
  void refreshPreview();
}

/**
 * A total width the operator typed. The letter height is scaled to reach it; letter spacing and line gaps do not scale,
 * so each new preview corrects the height again, a few times at most, until the width is within 0.05 mm.
 */
let widthTarget: { w: number; tries: number } | null = null;

export function setTextWidth(w: number): void {
  const r = textTool.get().preview?.result;
  if (!r || r.width <= 0 || !(w > 0)) return;
  widthTarget = { w, tries: 0 };
  towardWidth(r.width);
}

function towardWidth(current: number): void {
  const target = widthTarget;
  if (!target) return;
  if (Math.abs(current - target.w) < 0.05 || target.tries >= 4) { widthTarget = null; return; }
  target.tries++;
  const h = textStore.get().refHeight;
  const next = Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, Math.round(h * (target.w / current) * 1000) / 1000));
  if (next === h) { widthTarget = null; return; }
  editText({ refHeight: next });
}

let pending = 0;
/** Shapes the current text for the live preview. Older results that arrive late are dropped. */
export async function refreshPreview(): Promise<void> {
  const s = textStore.get(), font = fontOf(s), key = inputKey(s), ticket = ++pending;
  const problems = textProblems(s);
  if (!font || problems.text || problems.settings) { textTool.patch({ preview: null, status: 'idle', error: null, detail: '' }); return; }
  if (!canOutline(font)) { textTool.patch({ preview: null, status: 'traced', error: null, detail: '' }); return; }
  if (textTool.get().preview?.key === key) return;
  textTool.patch({ status: 'loading' });
  try {
    const result = await shapeOutlines(convertInput(s, font));
    if (ticket === pending) {
      textTool.patch({ preview: { key, result }, status: 'ready', error: null, detail: '' });
      towardWidth(result.width);
    }
  } catch (e) {
    if (ticket === pending) textTool.patch({ preview: null, status: 'error', error: e instanceof TextRenderError ? e.code : 'font-bad', detail: e instanceof TextRenderError ? e.detail : '' });
  }
}

const convertInput = (s: TextDraft, font: NonNullable<ReturnType<typeof fontOf>>) => ({
  text: s.text, font, refGlyph: s.refGlyph.trim(), refHeight: s.refHeight, align: s.align, lineGap: s.lineGap, tracking: s.tracking
});

const textName = (text: string): string => text.replace(/\s+/g, ' ').trim().slice(0, 40);

const nodesOf = (polys: Polygon[]): Subpath[] => polys.map(p => ({ closed: true, nodes: p.map(q => ({ p: q as Point })) }));

/** Pieces and holes the curves will cut as, the way nesting will read them. */
export function pieceCount(item: PathItem): { pieces: number; holes: number } {
  const built = buildParts(toPolygons([item]).closed);
  return { pieces: built.parts.length, holes: built.parts.reduce((n, p) => n + p.holes.length, 0) };
}

/**
 * Convert to curves: the text becomes an object on the page, at its real size in mm.
 * With "join" on, overlapping parts of letters are welded into clean cutting outlines; off, the font's own
 * contours are kept (drawn and cut non-zero, as the font defines them). One undo step.
 */
export async function convertToCurves(): Promise<boolean> {
  const s = textStore.get(), font = fontOf(s), tool = textTool.get();
  const problems = textProblems(s);
  if (!font || problems.text || problems.settings || tool.busy) return false;
  textTool.patch({ busy: true, error: null, detail: '' });
  const token = sessionToken();
  try {
    let subpaths: Subpath[], nonzero = false;
    const outline = canOutline(font);
    if (outline) {
      const r = tool.preview?.key === inputKey(s) ? tool.preview.result : await shapeOutlines(convertInput(s, font));
      if (s.join) subpaths = nodesOf(glyphPolygons(r, true));
      else { subpaths = r.glyphs.flatMap(g => g.subpaths); nonzero = true; }
    } else {
      // Fonts without a readable file are traced; tracing already merges what touches.
      subpaths = nodesOf((await textToRings(convertInput(s, font))).rings);
    }
    // Shaping is asynchronous: text typed for one document never lands in another opened meanwhile.
    if (!isCurrent(token)) return false;
    const source: TextSource = { text: s.text, font: font.id, refGlyph: s.refGlyph.trim(), refHeight: s.refHeight, align: s.align, lineGap: s.lineGap, tracking: s.tracking, joined: s.join || !outline };
    const base: PathItem = { ...pathItem('text', textName(s.text), subpaths, DEFAULT_STYLE), ...(nonzero ? { fillRule: 'nonzero' as const } : {}), text: source };
    const item = transformItem(base, translate(tool.at[0], tool.at[1])) as PathItem;
    const editing = editedItem(tool);
    if (editing) {
      const placed = { ...item, id: editing };
      editDoc(d => updateItems(d, [editing], () => placed));
      designStore.patch({ selected: [editing] });
    } else addItem(item);
    const { pieces, holes } = pieceCount(item);
    textTool.patch({ busy: false, editing: null });
    designStore.patch({ tool: 'pick' });
    toast(tr(editing ? 'tt.updated' : 'tt.converted', { pieces, holes }));
    return true;
  } catch (e) {
    if (isCurrent(token)) textTool.patch({ busy: false, error: e instanceof TextRenderError ? e.code : 'blank', detail: e instanceof TextRenderError ? e.detail : '' });
    return false;
  }
}

/* ---------- several kinds of text, in rows ---------- */

/** Where rows land: down the page from `at`, each aligned within the widest row, so they read as one job. */
export function stackOnPage(at: Point, rows: { w: number; h: number; align: TextAlign }[]): Point[] {
  const widest = Math.max(0, ...rows.map(r => r.w));
  let y = at[1];
  return rows.map(r => {
    const x = at[0] + (r.align === 'left' ? 0 : r.align === 'right' ? widest - r.w : (widest - r.w) / 2);
    const top = y;
    y += r.h + ROW_GAP_MM;
    return [x, top];
  });
}

let rowTicket = 0;
/** Shapes the typed rows for the canvas. Rows that have not changed keep their outlines. */
export async function refreshRowPreviews(): Promise<void> {
  const me = ++rowTicket, old = textTool.get().rowPreviews, next: TextToolState['rowPreviews'] = {};
  for (const v of typedViews(batchStore.get(), textStore.get().fonts)) {
    if (!v.key || !v.font || !v.preset || !canOutline(v.font)) continue;
    if (old[v.row.id]?.key === v.key) { next[v.row.id] = old[v.row.id]; continue; }
    // Converting says what is wrong with a row that cannot be shaped.
    try { next[v.row.id] = { key: v.key, result: await shapeOutlines(rowInput(v.row, v.preset, v.font)) }; }
    catch { next[v.row.id] = { key: v.key, result: null }; }
    if (me !== rowTicket) return;
  }
  textTool.patch({ rowPreviews: next });
}

function rowItem(v: RowView, shift: Point): PathItem {
  const { row, result } = v, preset = v.preset!;
  const source: TextSource = { text: row.text, font: v.font!.id, refGlyph: glyphOf(preset), refHeight: preset.refHeight, align: preset.align, lineGap: preset.lineGap, tracking: 0, joined: true };
  const base: PathItem = { ...pathItem('text', textName(row.text), nodesOf(result!.render.rings), DEFAULT_STYLE), text: source };
  return transformItem(base, translate(shift[0], shift[1])) as PathItem;
}

/**
 * Every typed row becomes text curves on the page, stacked from where the text was placed, in one undo step. All or
 * nothing: if a row fails, is stopped or changes while converting, nothing lands and the rows stay to be fixed.
 */
export async function convertRowsToCurves(): Promise<boolean> {
  if (batchStore.get().busy || !rowsReady()) return false;
  await convertAll();
  const s = batchStore.get(), views = typedViews(s, textStore.get().fonts);
  if (s.busy || !canAddAll(views)) return false;
  const boxes = views.map(v => bboxOf(v.result!.render.rings.flat()));
  const places = stackOnPage(textTool.get().at, views.map((v, i) => ({ w: boxes[i].x1 - boxes[i].x0, h: boxes[i].y1 - boxes[i].y0, align: v.preset!.align })));
  addToPage(views.map((v, i) => rowItem(v, [places[i][0] - boxes[i].x0, places[i][1] - boxes[i].y0])));
  const pieces = views.reduce((n, v) => n + v.result!.built.parts.length, 0);
  const holes = views.reduce((n, v) => n + v.result!.built.parts.reduce((m, p) => m + p.holes.length, 0), 0);
  // The rows are cleared next, so the outlines are written now rather than after the typing delay.
  void flushSave();
  resetBatch();
  textTool.patch({ rowPreviews: {} });
  designStore.patch({ tool: 'pick' });
  toast(views.length === 1 ? tr('tt.converted', { pieces, holes }) : tr('tt.rows.converted', { n: views.length, pieces, holes }));
  return true;
}

/** The Text tool's Convert to curves, for whichever form is showing. */
export const convertTextTool = (): Promise<boolean> => (usingRows(textTool.get()) ? convertRowsToCurves() : convertToCurves());

/** Opens text curves made by the Text tool with the text and settings they were made from. */
export function editTextItem(id: string): void {
  const found = findTop(currentDoc(), id), item = found?.item;
  if (!item || item.type !== 'path' || !item.text) return;
  const src = item.text, fonts = textStore.get().fonts;
  editText({
    text: src.text, refGlyph: src.refGlyph, refHeight: src.refHeight, align: src.align, lineGap: src.lineGap, tracking: src.tracking,
    join: src.joined, ...(fonts.some(f => f.id === src.font) ? { fontId: src.font } : {})
  });
  // The curves' own top-left on the page is where the new ones go.
  const pts = toPolygons([item]).closed.flat();
  const at: Point = pts.length ? [Math.min(...pts.map(p => p[0])), Math.min(...pts.map(p => p[1]))] : textTool.get().at;
  textTool.patch({ editing: id, at, preview: null });
  startTextTool('text');
}

export function cancelTextEdit(): void {
  textTool.patch({ editing: null });
}

export function placeText(at: Point): void {
  textTool.patch({ at: [Math.round(at[0] * 10) / 10, Math.round(at[1] * 10) / 10] });
}
