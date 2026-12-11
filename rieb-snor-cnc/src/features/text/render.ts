import { inkBounds, outlines } from '../../engines/text-engine/trace';
import catalog from './font-catalog.json';
import latinCatalog from './font-catalog-latin.json';
import type { Polygon } from '../../types/geometry';
import { scaleOutlines } from './geometry';

export interface FontChoice {
  /** `local`: read from this computer's own font files through the browser (Chrome and Edge on desktop). */
  id: string; family: string; weight: number; label: string; source: 'bundled' | 'local' | 'system' | 'file';
  /** A TrueType or OpenType file the outline engine can read. Fonts without one are traced from the browser's rendering. */
  file?: string;
  /** Added to the page when first chosen, rather than by the stylesheet, so the many bundled fonts cost nothing until used. */
  lazy?: boolean;
  /** For bundled fonts: the licence they are shipped under (SPDX id). */
  licence?: string;
  /** `latin`: an English font with no Khmer letters. Absent for Khmer fonts (most of which also have English letters). */
  script?: 'latin';
}

export const DEFAULT_FONT_ID = 'rieb-cnc-khmer';

/**
 * Shipped with the app, so they work on every device. The first two are loaded by the stylesheet; the rest are the
 * openly licensed Khmer fonts copied by scripts/bundle-fonts.py, each under its own family name so it never mixes
 * with an installed font of the same name.
 */
export const BUNDLED_FONTS: FontChoice[] = [
  { id: DEFAULT_FONT_ID, family: 'Rieb CNC Khmer', weight: 400, label: 'Rieb CNC Khmer', source: 'bundled', file: 'fonts/RiebCNC-Khmer-Regular.ttf', licence: 'LGPL-2.1-or-later' },
  { id: 'khmer-os-content', family: 'Khmer OS Content', weight: 400, label: 'Khmer OS Content', source: 'bundled', file: 'fonts/KhmerOS-Content.ttf', licence: 'LGPL-2.1-or-later' },
  ...catalog.map(c => ({ id: c.id, family: `RC ${c.id}`, weight: 400, label: c.label, source: 'bundled' as const, file: c.file, lazy: true, licence: c.licence })),
  // Openly licensed English fonts, copied by scripts/bundle-latin-fonts.py.
  ...latinCatalog.map(c => ({ id: c.id, family: `RC ${c.id}`, weight: 400, label: c.label, source: 'bundled' as const, file: c.file, lazy: true, licence: c.licence, script: 'latin' as const }))
];

const KHMER_CHAR = /[\u1780-\u17ff\u19e0-\u19ff]/;
/** The usual reference letter of each kind of font: ក for Khmer, the capital H for English. */
export const KHMER_GLYPH = 'ក', LATIN_GLYPH = 'H';

/**
 * The reference letter to measure in `font`: an English font has no ក to measure, so a Khmer reference letter
 * becomes H, the height of its capitals. Any other letter is kept as it is.
 */
export function glyphForFont(font: FontChoice | null | undefined, glyph: string): string {
  return font?.script === 'latin' && KHMER_CHAR.test(glyph) ? LATIN_GLYPH : glyph;
}

/**
 * The reference letter after changing from font `from` to font `to`: ក becomes H for an English font, and H set that
 * way goes back to ក when a Khmer font is chosen again.
 */
export function glyphAfterFontChange(from: FontChoice | null | undefined, to: FontChoice | null | undefined, glyph: string): string {
  if (to?.script === 'latin') return glyphForFont(to, glyph);
  return to && from?.script === 'latin' && glyph.trim() === LATIN_GLYPH ? KHMER_GLYPH : glyph;
}

/** English fonts commonly installed with Windows and macOS, offered by name the same way. */
const SYSTEM_LATIN = [
  'Arial', 'Arial Black', 'Impact', 'Verdana', 'Tahoma', 'Trebuchet MS', 'Segoe UI', 'Calibri', 'Cambria', 'Candara', 'Franklin Gothic Medium',
  'Times New Roman', 'Georgia', 'Palatino Linotype', 'Book Antiqua', 'Century Gothic', 'Bahnschrift', 'Comic Sans MS', 'Segoe Script',
  'Helvetica', 'Helvetica Neue', 'Futura', 'Gill Sans', 'Avenir', 'Optima', 'Didot', 'Baskerville', 'Rockwell', 'Cooper Black'
];

/** Khmer fonts commonly installed with Windows, macOS, Khmer Unicode packs or Google Fonts. Only those found are offered. */
const SYSTEM_CANDIDATES = [
  'Khmer OS Battambang', 'Khmer OS Siemreap', 'Khmer OS Muol Light', 'Khmer OS Muol', 'Khmer OS Muol Pali', 'Khmer OS Bokor',
  'Khmer OS Content', 'Khmer OS System', 'Khmer OS Fasthand', 'Khmer OS Freehand', 'Khmer OS Metal Chrieng',
  'Khmer UI', 'DaunPenh', 'MoolBoran', 'Khmer MN', 'Khmer Sangam MN', 'Noto Sans Khmer', 'Noto Serif Khmer',
  'Kantumruy Pro', 'Hanuman', 'Koulen', 'Dangrek', 'Bayon', 'Bokor', 'Siemreap', 'Content', 'Angkor', 'Preahvihear', 'Suwannaphum'
];

const fontCss = (f: FontChoice, px: number) => `${f.weight} ${px}px "${f.family}"`;

/** A font is installed when text set in it measures differently from text set in a generic fallback. */
function installed(family: string, ctx: CanvasRenderingContext2D): boolean {
  const sample = 'កខគឃង ញដឋ abcmwi 0123';
  return ['monospace', 'serif', 'sans-serif'].some(generic => {
    ctx.font = `72px ${generic}`;
    const base = ctx.measureText(sample).width;
    ctx.font = `72px "${family}", ${generic}`;
    return Math.abs(ctx.measureText(sample).width - base) > 0.5;
  });
}

export function findSystemFonts(): FontChoice[] {
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx) return [];
  // A font that is also bundled is offered once, as the bundled one with exact outlines.
  const found = (list: string[]) => list.filter(f => !BUNDLED_FONTS.some(b => b.label === f) && installed(f, ctx));
  return [
    ...found(SYSTEM_CANDIDATES).map((family): FontChoice => ({ id: `system-${family}`, family, weight: 400, label: family, source: 'system' })),
    ...found(SYSTEM_LATIN).map((family): FontChoice => ({ id: `system-${family}`, family, weight: 400, label: family, source: 'system', script: 'latin' }))
  ];
}

let uploads = 0;
/** Used only where the browser cannot hash a file, so that a counter alone never repeats an id from an earlier session. */
const SESSION = Math.random().toString(36).slice(2, 8);

/**
 * An uploaded font's id comes from the file's contents. Styles are saved with their font's id and uploads last one
 * session, so after a reload the same file uploaded again finds its styles, and a different file can never take over
 * a style's font. A browser without Web Crypto (a page served over plain http) gets an id for this session only.
 */
async function uploadId(bytes: ArrayBuffer): Promise<string> {
  try {
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    return `file-${[...digest.subarray(0, 12)].map(b => b.toString(16).padStart(2, '0')).join('')}`;
  } catch {
    return `file-${SESSION}-${uploads + 1}`;
  }
}

/** Uploaded TrueType and OpenType files, by font id, for the outline engine. Kept for this session only. */
export const uploadedBytes = new Map<string, ArrayBuffer>();
/** Fonts already loaded from a file this session, by id: the same file again is the same font, not a second copy. */
const uploadedFonts = new Map<string, FontChoice>();

/** Loads a font file for this session only; it is never uploaded anywhere. */
export async function loadFontFile(file: File): Promise<FontChoice> {
  if (!/\.(ttf|otf|woff2?)$/i.test(file.name)) throw new TextRenderError('font-type');
  if (file.size > 30e6) throw new TextRenderError('font-size');
  const bytes = await file.arrayBuffer();
  const id = await uploadId(bytes);
  let font = uploadedFonts.get(id);
  if (!font) {
    const family = `RiebSnor Upload ${++uploads}`;
    const face = new FontFace(family, bytes);
    try { await face.load(); } catch { throw new TextRenderError('font-bad'); }
    document.fonts.add(face);
    const ctx = document.createElement('canvas').getContext('2d');
    font = { id, family, weight: 400, label: file.name.replace(/\.(ttf|otf|woff2?)$/i, ''), source: 'file', ...(ctx && !hasKhmer(family, ctx) ? { script: 'latin' as const } : {}) };
    uploadedFonts.set(id, font);
  }
  // WOFF and WOFF2 are compressed; only plain TrueType and OpenType can be read for outlines.
  if (/\.(ttf|otf)$/i.test(file.name)) uploadedBytes.set(id, bytes);
  return font;
}

const fileBytes = new Map<string, Promise<ArrayBuffer>>();

/** The font's own file, for the outline engine and for adding it to the page; undefined when it has none. */
export function fontBytes(f: FontChoice): Promise<ArrayBuffer | undefined> {
  const up = uploadedBytes.get(f.id);
  if (up) return Promise.resolve(up);
  if (f.source === 'local') return localBytes(f.id);
  if (!f.file) return Promise.resolve(undefined);
  let p = fileBytes.get(f.file);
  if (!p) {
    p = fetch(`${import.meta.env.BASE_URL}${f.file}`).then(r => { if (!r.ok) throw new Error(`font ${r.status}`); return r.arrayBuffer(); });
    // A failed load (offline before the first visit, say) is tried again next time.
    p.catch(() => fileBytes.delete(f.file!));
    fileBytes.set(f.file, p);
  }
  return p;
}

const faces = new Map<string, Promise<void>>();

/** Adds a lazily loaded bundled font, or a font read from this computer, to the page, once. Others are already there. */
export function ensureFace(f: FontChoice): Promise<void> {
  if (!f.lazy && f.source !== 'local') return Promise.resolve();
  let p = faces.get(f.id);
  if (!p) {
    p = (async () => {
      const bytes = await fontBytes(f);
      if (!bytes) throw new TextRenderError('font-bad');
      const face = new FontFace(f.family, bytes, { weight: String(f.weight) });
      try { await face.load(); } catch { throw new TextRenderError('font-bad'); }
      document.fonts.add(face);
    })();
    p.catch(() => faces.delete(f.id));
    faces.set(f.id, p);
  }
  return p;
}

/** What the browser gives for each font on this computer (Local Font Access). */
interface LocalFontData { family: string; fullName: string; postscriptName: string; style: string; blob(): Promise<Blob> }
type QueryLocalFonts = (options?: { postscriptNames?: string[] }) => Promise<LocalFontData[]>;
const queryLocalFonts = (): QueryLocalFonts | undefined => (globalThis as { queryLocalFonts?: QueryLocalFonts }).queryLocalFonts;

/** Whether this browser can read the computer's font files (Chrome and Edge on desktop). */
export const localFontsSupported = (): boolean => typeof queryLocalFonts() === 'function' && typeof FontFace === 'function';

/** 'granted' when the person already allowed it, so the fonts can be listed without asking again. */
export async function localFontsPermission(): Promise<PermissionState | 'unsupported'> {
  if (!localFontsSupported()) return 'unsupported';
  try { return (await navigator.permissions.query({ name: 'local-fonts' as PermissionName })).state; } catch { return 'prompt'; }
}

const localData = new Map<string, LocalFontData>();
const KHMER_SAMPLE = 'កខគឃងចឆជញដឋណតថទធនបផពភមយរលវសហឡអ';

/** A font covers Khmer when Khmer text set in it measures differently from the fallback. Old Limon-style and English fonts do not. */
function hasKhmer(family: string, ctx: CanvasRenderingContext2D): boolean {
  return ['monospace', 'serif'].some(generic => {
    ctx.font = `72px ${generic}`;
    const base = ctx.measureText(KHMER_SAMPLE).width;
    ctx.font = `72px "${family.replace(/"/g, '')}", ${generic}`;
    return Math.abs(ctx.measureText(KHMER_SAMPLE).width - base) > 0.5;
  });
}

/**
 * The fonts installed on this computer, read through the browser: Khmer fonts first, then English ones. The files
 * stay on the computer; they are read only when a font is chosen, so its real outlines are used. Fonts the app
 * already includes are left out. Asks for permission the first time, so call it from a click.
 */
export async function findLocalFonts(): Promise<FontChoice[]> {
  const query = queryLocalFonts();
  const ctx = document.createElement('canvas').getContext('2d');
  if (!query || !ctx) return [];
  const all = await query();
  const bundled = new Set(BUNDLED_FONTS.map(b => b.label.toLowerCase()));
  const khmer = new Map<string, boolean>(), out: FontChoice[] = [];
  for (const d of all) {
    if (localData.has(d.postscriptName) || bundled.has(d.fullName.toLowerCase())) continue;
    let ok = khmer.get(d.family);
    if (ok === undefined) khmer.set(d.family, ok = hasKhmer(d.family, ctx));
    localData.set(d.postscriptName, d);
    out.push({ id: `local-${d.postscriptName}`, family: `RC local ${d.postscriptName}`, weight: 400, label: d.fullName, source: 'local', ...(ok ? {} : { script: 'latin' as const }) });
  }
  return out.sort((a, b) => Number(a.script === 'latin') - Number(b.script === 'latin') || a.label.localeCompare(b.label));
}

async function localBytes(id: string): Promise<ArrayBuffer | undefined> {
  const d = localData.get(id.replace(/^local-/, ''));
  if (!d) return undefined;
  const bytes = await (await d.blob()).arrayBuffer();
  uploadedBytes.set(id, bytes);
  return bytes;
}

export type TextRenderCode = 'font-type' | 'font-size' | 'font-bad' | 'no-canvas' | 'ref-blank' | 'blank' | 'missing';
export class TextRenderError extends Error {
  /** For 'missing': the characters the font has no glyph for. */
  constructor(readonly code: TextRenderCode, readonly detail = '') { super(code); }
}

function canvas(w: number, h: number): CanvasRenderingContext2D {
  const c = document.createElement('canvas');
  c.width = Math.max(1, w); c.height = Math.max(1, h);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new TextRenderError('no-canvas');
  return ctx;
}

function coverage(ctx: CanvasRenderingContext2D): Uint8Array {
  const { width: w, height: h } = ctx.canvas, rgba = ctx.getImageData(0, 0, w, h).data, a = new Uint8Array(w * h);
  for (let i = 0; i < a.length; i++) a[i] = rgba[i * 4 + 3];
  return a;
}

/** Ink height of a glyph drawn at `px`, from its traced outline, so it is accurate to a fraction of a pixel. */
function glyphInk(font: FontChoice, glyph: string, px: number): number {
  const size = Math.ceil(px * 3), ctx = canvas(size, size);
  ctx.font = fontCss(font, px);
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(glyph, px, px * 2);
  const a = coverage(ctx);
  ctx.canvas.width = ctx.canvas.height = 0;
  if (!inkBounds(a, size, size)) return 0;
  const ys = outlines(a, size, size, { tolerance: 0, minArea: 1 }).flat().map(p => p[1]);
  return Math.max(...ys) - Math.min(...ys);
}

/** Ink height of the reference glyph as a fraction of the font size, measured from the browser's own rendering. */
export async function referenceRatio(font: FontChoice, glyph: string): Promise<number> {
  const px = 400;
  await ensureFace(font);
  await document.fonts.load(fontCss(font, px), glyph);
  const ink = glyphInk(font, glyph, px);
  if (!ink) throw new TextRenderError('ref-blank');
  return ink / px;
}

export interface TextRenderInput {
  text: string; font: FontChoice; refGlyph: string; refHeight: number;
  align: 'left' | 'center' | 'right'; lineGap: number;
}

export interface TextRenderResult {
  /** Closed outlines in mm, top-left of the text at 0, 0. */
  rings: Polygon[];
  /** Pixels per mm actually used; lower than asked when a line was too large to draw at once. */
  pxPerMm: number;
  /** The reference glyph's ink height at the final scale, as a check on the scale. */
  refMeasured: number;
  lines: number;
  /** `outline`: the font's own curves (HarfBuzz). `trace`: traced from the browser's rendering. */
  method: 'outline' | 'trace';
}

const WANTED_PX_PER_MM = 4, MIN_PX_PER_MM = 1.5, MAX_SIDE = 16000, MAX_AREA = 14e6, SIMPLIFY_MM = 0.05;

const tick = () => new Promise(r => setTimeout(r));

/**
 * Draws each line with the browser's text engine, which shapes Khmer correctly (subscripts, vowels, reordering),
 * then traces the ink into closed outlines scaled so the reference glyph is exactly `refHeight` mm tall.
 */
export async function renderText(input: TextRenderInput, onProgress?: (done: number, total: number) => void): Promise<TextRenderResult> {
  const { font } = input;
  const lines = input.text.split(/\r?\n/).map(l => l.replace(/\s+$/, ''));
  await ensureFace(font);
  await document.fonts.load(fontCss(font, 100), input.text + input.refGlyph);
  const ratio = await referenceRatio(font, input.refGlyph);
  const measure = canvas(1, 1);
  const sizeAt = (pxPerMm: number) => {
    const fontPx = input.refHeight * pxPerMm / ratio;
    measure.font = fontCss(font, fontPx);
    const pad = Math.ceil(4 + fontPx * 0.04);
    return lines.map(line => {
      const m = measure.measureText(line || ' ');
      const left = Math.ceil(m.actualBoundingBoxLeft), asc = Math.ceil(m.actualBoundingBoxAscent);
      return { line, left, asc, pad, w: Math.ceil(m.actualBoundingBoxRight) + left + pad * 2, h: asc + Math.ceil(m.actualBoundingBoxDescent) + pad * 2 };
    });
  };
  let pxPerMm = WANTED_PX_PER_MM;
  const first = sizeAt(pxPerMm);
  const shrink = Math.min(1, ...first.map(s => Math.min(MAX_SIDE / s.w, MAX_SIDE / s.h, Math.sqrt(MAX_AREA / (s.w * s.h)))));
  if (shrink < 1) pxPerMm = Math.max(MIN_PX_PER_MM, pxPerMm * shrink * 0.98);
  const sizes = shrink < 1 ? sizeAt(pxPerMm) : first;
  const fontPx = input.refHeight * pxPerMm / ratio;

  const blocks: { rings: Polygon[]; w: number; h: number }[] = [];
  for (let i = 0; i < sizes.length; i++) {
    onProgress?.(i, sizes.length);
    await tick();
    const s = sizes[i];
    if (!s.line.trim()) { blocks.push({ rings: [], w: 0, h: input.refHeight }); continue; }
    const ctx = canvas(s.w, s.h);
    ctx.font = fontCss(font, fontPx);
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(s.line, s.pad + s.left, s.pad + s.asc);
    const px = outlines(coverage(ctx), s.w, s.h, { tolerance: SIMPLIFY_MM * pxPerMm, minArea: Math.max(2, (0.5 * pxPerMm) ** 2) });
    ctx.canvas.width = ctx.canvas.height = 0;
    const rings = scaleOutlines(px, 1 / pxPerMm);
    const flat = rings.flat();
    blocks.push({ rings, w: flat.length ? Math.max(...flat.map(p => p[0])) : 0, h: flat.length ? Math.max(...flat.map(p => p[1])) : 0 });
  }
  onProgress?.(sizes.length, sizes.length);

  const width = Math.max(0, ...blocks.map(b => b.w));
  const rings: Polygon[] = [];
  let y = 0;
  for (const b of blocks) {
    const dx = input.align === 'center' ? (width - b.w) / 2 : input.align === 'right' ? width - b.w : 0;
    for (const r of b.rings) rings.push(r.map(([px, py]) => [+(px + dx).toFixed(3), +(py + y).toFixed(3)]));
    y += b.h + input.lineGap;
  }
  if (!rings.length) throw new TextRenderError('blank');

  // Re-measure the reference glyph at (up to) the size the text was drawn, as an independent check on the scale.
  const checkPx = Math.min(fontPx, MAX_SIDE / 3);
  const refMeasured = glyphInk(font, input.refGlyph, checkPx) * (fontPx / checkPx) / pxPerMm;
  return { rings, pxPerMm, refMeasured, lines: lines.filter(l => l.trim()).length, method: 'trace' };
}
