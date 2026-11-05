import { tr } from '../../app/i18n';
import type { BuildResult } from '../../engines/geometry-engine/parts';
import { toSVG } from '../../engines/export/svg-export';
import { saveFile } from '../../services/download';
import { startJob } from '../../services/engine-client';
import { commit, projectStore } from '../../stores/project-store';
import { Store } from '../../stores/store';
import { closeModal, go, toast } from '../../stores/ui-store';
import { summarise, textDesign, type TextSummary } from './geometry';
import { textToRings } from './convert';
import { markRecent } from './font-prefs';
import {
  BUNDLED_FONTS, DEFAULT_FONT_ID, findLocalFonts, findSystemFonts, loadFontFile, localFontsPermission, referenceRatio, TextRenderError, uploadedBytes,
  type FontChoice, type TextRenderCode, type TextRenderResult
} from './render';

export const MAX_CHARS = 300, MIN_HEIGHT = 5, MAX_HEIGHT = 1000, MIN_TRACKING = -50, MAX_TRACKING = 500;

export interface TextDraft {
  text: string; fontId: string; refGlyph: string; refHeight: number; align: 'left' | 'center' | 'right'; lineGap: number;
  /** Extra space between letters, mm. */
  tracking: number;
  /** Join overlapping parts into clean cutting outlines when converting. */
  join: boolean;
}

export interface TextState extends TextDraft {
  fonts: FontChoice[];
  fontsScanned: boolean;
  /** Reading this computer's fonts through the browser: not offered, not asked yet, being read, done, or refused. */
  localFonts: 'unsupported' | 'ask' | 'loading' | 'done' | 'denied';
  /** Each step is done for one set of inputs; changing the text or settings re-opens it. */
  previewKey: string | null;
  acceptedKey: string | null;
  addedKey: string | null;
  result: { key: string; render: TextRenderResult; built: BuildResult; summary: TextSummary } | null;
  busy: { stage: 'render' | 'build'; done: number; total: number } | null;
  error: TextRenderCode | null;
  /** The characters behind a 'missing' error. */
  errorDetail: string;
  /** Reference glyph height over font size, for the live preview. */
  ratio: { font: string; glyph: string; value: number } | null;
}

const DRAFT = 'rieb-snor.text';
/** Drafts saved before Rieb CNC Khmer existed keep their text and sizes but start on the new default font. */
const DRAFT_VERSION = 2;
/** `doc` is the document the typed text belongs to; the text never shows in another document. */
function readDraft(): Partial<TextDraft> & { v?: number; doc?: string } {
  try { return JSON.parse(localStorage.getItem(DRAFT) || '{}'); } catch { return {}; }
}
const draft = readDraft();

export const textStore = new Store<TextState>({
  text: typeof draft.text === 'string' ? draft.text.slice(0, MAX_CHARS) : '',
  fontId: draft.v !== DRAFT_VERSION ? DEFAULT_FONT_ID
    : typeof draft.fontId === 'string' && /^(system|local)-/.test(draft.fontId) ? draft.fontId : BUNDLED_FONTS.some(f => f.id === draft.fontId) ? draft.fontId! : DEFAULT_FONT_ID,
  refGlyph: typeof draft.refGlyph === 'string' && draft.refGlyph.trim() ? draft.refGlyph : 'ក',
  refHeight: typeof draft.refHeight === 'number' && draft.refHeight >= MIN_HEIGHT && draft.refHeight <= MAX_HEIGHT ? draft.refHeight : 120,
  align: draft.align === 'left' || draft.align === 'right' ? draft.align : 'center',
  lineGap: typeof draft.lineGap === 'number' && draft.lineGap >= 0 ? draft.lineGap : 20,
  tracking: typeof draft.tracking === 'number' && draft.tracking >= MIN_TRACKING && draft.tracking <= MAX_TRACKING ? draft.tracking : 0,
  join: draft.join !== false,
  fonts: BUNDLED_FONTS, fontsScanned: false, localFonts: 'unsupported',
  previewKey: null, acceptedKey: null, addedKey: null, result: null, busy: null, error: null, errorDetail: '', ratio: null
});

export const inputKey = (s: TextDraft): string => JSON.stringify([s.text, s.fontId, s.refGlyph, s.refHeight, s.align, s.lineGap, s.tracking, s.join]);
export const fontOf = (s: TextState): FontChoice | undefined => s.fonts.find(f => f.id === s.fontId);

export type TextProblem = 'empty' | 'long' | 'font' | 'height' | 'glyph';
/** What stops a step, if anything. */
export function textProblems(s: TextState): { text: TextProblem | null; settings: TextProblem | null } {
  const text = !s.text.trim() ? 'empty' : s.text.length > MAX_CHARS ? 'long' : null;
  const glyph = [...s.refGlyph.trim()];
  const settings = !fontOf(s) ? 'font' : !(s.refHeight >= MIN_HEIGHT && s.refHeight <= MAX_HEIGHT) ? 'height' : !glyph.length || glyph.length > 4 ? 'glyph' : null;
  return { text, settings };
}

/** The document the text in the box was typed for. */
let draftDoc: string | undefined = draft.doc;

function saveDraft(): void {
  const { text, fontId, refGlyph, refHeight, align, lineGap, tracking, join } = textStore.get();
  try { localStorage.setItem(DRAFT, JSON.stringify({ v: DRAFT_VERSION, doc: draftDoc, text, fontId, refGlyph, refHeight, align, lineGap, tracking, join })); } catch { /* the draft is only a convenience */ }
}

export function editText(part: Partial<TextDraft>): void {
  if (part.fontId && part.fontId !== textStore.get().fontId) markRecent(part.fontId);
  if (part.text !== undefined) draftDoc = projectStore.get().project.id;
  textStore.patch({ ...part, error: null });
  saveDraft();
}

/**
 * Another document was opened: the typed text and the Khmer text window's results belong to the previous one, so they
 * are cleared, unless this is the document the text was typed for (as after a reload). The font, reference letter,
 * height and spacing are preferences and stay.
 */
export function resetTextForDocument(id: string): void {
  const s = textStore.get();
  const keep = draftDoc === id;
  textStore.patch({
    text: keep ? s.text : '', previewKey: null, acceptedKey: null, addedKey: null, result: null, busy: null, error: null, errorDetail: ''
  });
  if (!keep) { draftDoc = id; saveDraft(); }
}

/** Bundled, then this computer's fonts (exact when read through the browser, else by name), then loaded files. */
function setFonts(system: FontChoice[], local: FontChoice[]): void {
  // A font read from the computer replaces the same font offered by name only.
  const named = system.filter(f => !local.some(l => l.label === f.label || l.label.startsWith(`${f.label} `)));
  const uploaded = textStore.get().fonts.filter(f => f.source === 'file');
  textStore.patch({ fonts: [...BUNDLED_FONTS, ...local, ...named, ...uploaded] });
}

let system: FontChoice[] = [];

export function scanFonts(): void {
  if (textStore.get().fontsScanned) return;
  system = findSystemFonts();
  textStore.patch({ fontsScanned: true });
  setFonts(system, []);
  void (async () => {
    const state = await localFontsPermission();
    textStore.patch({ localFonts: state === 'unsupported' ? 'unsupported' : state === 'denied' ? 'denied' : 'ask' });
    // Allowed before: list them straight away, so a font chosen last time is found again.
    if (state === 'granted') await readLocalFonts();
    if (!fontOf(textStore.get())) editText({ fontId: DEFAULT_FONT_ID });
  })();
}

/** Reads the Khmer fonts installed on this computer. The browser asks the person the first time; call it from a click. */
export async function readLocalFonts(): Promise<void> {
  if (textStore.get().localFonts === 'loading') return;
  textStore.patch({ localFonts: 'loading' });
  try {
    const local = await findLocalFonts();
    setFonts(system, local);
    textStore.patch({ localFonts: 'done' });
  } catch {
    // Refused, or blocked by the browser's settings.
    textStore.patch({ localFonts: 'denied' });
  }
}

/** Takes a font loaded from a file off the list for this session. Bundled and installed fonts cannot be removed here. */
export function removeFont(id: string): void {
  const s = textStore.get(), f = s.fonts.find(x => x.id === id);
  if (!f || f.source !== 'file') return;
  uploadedBytes.delete(id);
  textStore.patch({ fonts: s.fonts.filter(x => x.id !== id) });
  if (s.fontId === id) editText({ fontId: DEFAULT_FONT_ID });
}

export async function addFontFile(file: File): Promise<void> {
  try {
    const font = await loadFontFile(file);
    textStore.patch({ fonts: [...textStore.get().fonts, font] });
    editText({ fontId: font.id });
  } catch (e) {
    textStore.patch({ error: e instanceof TextRenderError ? e.code : 'font-bad' });
  }
}

/** Measures the reference glyph for the live preview; cheap, and cached per font and glyph. */
export async function measureRatio(): Promise<void> {
  const s = textStore.get(), font = fontOf(s), glyph = s.refGlyph.trim();
  if (!font || !glyph || (s.ratio?.font === font.id && s.ratio.glyph === glyph)) return;
  try {
    const value = await referenceRatio(font, glyph);
    const now = textStore.get();
    if (now.fontId === font.id && now.refGlyph.trim() === glyph) textStore.patch({ ratio: { font: font.id, glyph, value } });
  } catch (e) {
    textStore.patch({ ratio: null, error: e instanceof TextRenderError ? e.code : null });
  }
}

export function confirmPreview(): void {
  textStore.patch({ previewKey: inputKey(textStore.get()) });
}

export async function convertText(): Promise<void> {
  const s = textStore.get(), font = fontOf(s);
  if (!font || s.busy) return;
  const key = inputKey(s);
  textStore.patch({ busy: { stage: 'render', done: 0, total: 1 }, error: null, result: null, acceptedKey: null });
  try {
    const render = await textToRings({ text: s.text, font, refGlyph: s.refGlyph.trim(), refHeight: s.refHeight, align: s.align, lineGap: s.lineGap, tracking: s.tracking },
      (done, total) => textStore.patch({ busy: { stage: 'render', done, total } }));
    textStore.patch({ busy: { stage: 'build', done: 0, total: 1 } });
    const built = await startJob({ kind: 'parts', polys: render.rings }).promise;
    const st = projectStore.get().project.settings;
    const summary = summarise(built, { w: st.sheetW, h: st.sheetH, margin: st.margin });
    // Inputs edited while converting make this result belong to text that is no longer on screen.
    if (inputKey(textStore.get()) === key) textStore.patch({ result: { key, render, built, summary }, busy: null });
    else textStore.patch({ busy: null });
  } catch (e) {
    textStore.patch({ busy: null, error: e instanceof TextRenderError ? e.code : 'blank', errorDetail: e instanceof TextRenderError ? e.detail : '' });
    if (!(e instanceof TextRenderError)) toast(tr('toast.failed', { why: e instanceof Error ? e.message : String(e) }), true);
  }
}

export function acceptOutlines(): void {
  textStore.patch({ acceptedKey: inputKey(textStore.get()) });
}

export function addToProject(): void {
  const s = textStore.get(), font = fontOf(s);
  if (!s.result || !font) return;
  const design = textDesign(s.text, font.label, s.result.built, s.result.render.rings.length);
  commit(p => ({ ...p, designs: [...p.designs, design] }));
  textStore.patch({ addedKey: s.result.key });
  toast(tr('text.added', { name: design.name }));
  closeModal();
  go('nest');
}

export function downloadTextSvg(): void {
  const s = textStore.get();
  if (!s.result) return;
  const items = s.result.built.parts.map(p => ({ outers: p.outers, holes: p.holes, area: p.area }));
  const w = Math.ceil(s.result.summary.width) + 1, h = Math.ceil(s.result.summary.height) + 1;
  const name = `khmer-text-${s.refHeight}mm.svg`;
  saveFile(name, toSVG(items, w, h, null), 'image/svg+xml');
  toast(tr('toast.saved', { name }));
}

export function restartText(): void {
  editText({ text: '' });
  textStore.patch({ previewKey: null, acceptedKey: null, addedKey: null, result: null });
}
