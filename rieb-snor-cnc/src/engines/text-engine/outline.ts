import type { Font as HbFont } from 'harfbuzzjs';
import type { BBox, Point } from '../../types/geometry';
import { flatten, subpathsBBox } from '../vector-engine/path';
import type { Subpath, VNode } from '../vector-engine/types';

/**
 * Khmer text to vector outlines straight from the font file.
 *
 * HarfBuzz (the shaper inside Chrome, Firefox and Android) applies the font's own Khmer rules: coeng subscripts,
 * pre-base vowels, stacked signs and mark positioning. Each shaped glyph's outline is then read from the font
 * as quadratic and cubic Bézier segments, so the result is the font's real curves, not a tracing of pixels.
 * Overlapping glyph contours are kept as the font has them; joining them is a separate, explicit step.
 */

export type HarfBuzz = typeof import('harfbuzzjs');

export interface OutlineFont {
  hb: HarfBuzz;
  font: HbFont;
  upem: number;
  /** Glyph ids per code point, for reporting characters the font does not have. */
  has: (cp: number) => boolean;
  draw: (gid: number, map: (x: number, y: number) => Point) => Subpath[];
}

/** Reads a TrueType or OpenType font. WOFF and WOFF2 are compressed containers HarfBuzz cannot read. */
export function openFont(hb: HarfBuzz, bytes: ArrayBuffer | Uint8Array): OutlineFont {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const tag = String.fromCharCode(data[0], data[1], data[2], data[3]);
  if (tag === 'wOFF' || tag === 'wOF2') throw new OutlineError('font-compressed');
  if (!(tag === '\u0000\u0001\u0000\u0000' || tag === 'OTTO' || tag === 'true' || tag === 'ttcf')) throw new OutlineError('font-bad');
  const face = new hb.Face(new hb.Blob(data), 0);
  if (!face.upem) throw new OutlineError('font-bad');
  const font = new hb.Font(face);
  const cmap = new Set(face.collectUnicodes());
  if (!cmap.size) throw new OutlineError('font-bad');

  // One set of drawing callbacks per font; each call points them at a fresh list of subpaths.
  let out: Subpath[] = [], cur: VNode[] | null = null, map: (x: number, y: number) => Point = (x, y) => [x, y];
  const funcs = new hb.DrawFuncs();
  const last = (): VNode => cur![cur!.length - 1];
  funcs.setMoveToFunc((x, y) => { cur = [{ p: map(x, y) }]; out.push({ closed: false, nodes: cur }); });
  funcs.setLineToFunc((x, y) => { cur?.push({ p: map(x, y) }); });
  funcs.setQuadraticToFunc((cx, cy, x, y) => {
    if (!cur) return;
    // A quadratic is a cubic with its control points two thirds of the way to the quadratic one.
    const a = last().p, c = map(cx, cy), b = map(x, y);
    last().o = [a[0] + (2 / 3) * (c[0] - a[0]), a[1] + (2 / 3) * (c[1] - a[1])];
    cur.push({ p: b, i: [b[0] + (2 / 3) * (c[0] - b[0]), b[1] + (2 / 3) * (c[1] - b[1])] });
  });
  funcs.setCubicToFunc((c1x, c1y, c2x, c2y, x, y) => {
    if (!cur) return;
    last().o = map(c1x, c1y);
    cur.push({ p: map(x, y), i: map(c2x, c2y) });
  });
  funcs.setClosePathFunc(() => {
    if (!cur) return;
    const sp = out[out.length - 1];
    sp.closed = true;
    // The font repeats the start point to close; here the closing segment runs from the last node to the first.
    const a = cur[0], b = cur[cur.length - 1];
    if (cur.length > 1 && Math.abs(a.p[0] - b.p[0]) < 1e-9 && Math.abs(a.p[1] - b.p[1]) < 1e-9) {
      if (b.i) a.i = b.i;
      cur.pop();
    }
    cur = null;
  });

  return {
    hb, font, upem: face.upem, has: cp => cmap.has(cp),
    draw: (gid, m) => {
      out = []; cur = null; map = m;
      font.drawGlyph(gid, funcs);
      return out.filter(s => s.nodes.length >= 2);
    }
  };
}

export type OutlineCode = 'font-compressed' | 'font-bad' | 'missing' | 'ref-blank' | 'blank';
export class OutlineError extends Error {
  constructor(readonly code: OutlineCode, readonly detail = '') { super(detail ? `${code}: ${detail}` : code); }
}

export interface OutlineInput {
  text: string;
  /** Glyph whose ink height is set to `refHeight`, e.g. ក. */
  refGlyph: string;
  refHeight: number;
  align: 'left' | 'center' | 'right';
  /** Clear space between the ink of one line and the next, in mm. */
  lineGap: number;
  /** Extra space after each letter (grapheme cluster), in mm. Marks stay on their letter. */
  tracking?: number;
}

/**
 * A second font for the letters the main font does not have, as a browser does: a Khmer font without English letters
 * sets its English words in this one. It is used only for runs of non-Khmer text the main font cannot set, at the
 * same em size as the main font.
 */
export type Fallback = OutlineFont | null | undefined;

export interface OutlineGlyph {
  /** Line number and the text index the glyph came from. */
  line: number;
  cluster: number;
  subpaths: Subpath[];
}

export interface OutlineResult {
  /** Glyph outlines in mm, Y down, with the ink's top-left corner at 0, 0. */
  glyphs: OutlineGlyph[];
  width: number;
  height: number;
  /** Millimetres per font unit. */
  scale: number;
  /** Ink height of the reference glyph at that scale, measured on its outline, as a check. */
  refMeasured: number;
  lines: number;
}

const KHMER = /[ក-៿᧠-᧿]/;
const NEUTRAL = /[\s​-‍ ]/;

/** Splits a line into Khmer and non-Khmer runs, so each is shaped with its own script's rules. Spaces join the run before them. */
export function runs(line: string): string[] {
  const out: string[] = [];
  let run = '', khmer: boolean | null = null;
  for (const ch of line) {
    const k: boolean | null = NEUTRAL.test(ch) ? khmer : KHMER.test(ch);
    if (run && k !== khmer && !NEUTRAL.test(ch)) { out.push(run); run = ''; }
    run += ch;
    khmer = k;
  }
  if (run) out.push(run);
  return out;
}

/** A shaped glyph: its font, and the size of that font's units in the main font's units. */
interface Placed { cluster: number; gid: number; x: number; y: number; font: OutlineFont; k: number }

/** Characters of `text` the font (or, for non-Khmer letters, its fallback) has no glyph for. Spaces and zero-width joiners need none. */
export function missingChars(f: OutlineFont, text: string, fallback?: Fallback): string[] {
  const has = (c: string) => { const cp = c.codePointAt(0)!; return f.has(cp) || (!!fallback && !KHMER.test(c) && fallback.has(cp)); };
  return [...new Set([...text].filter(c => !NEUTRAL.test(c) && !has(c)))];
}

/** The font a run is set in: the main font, unless it lacks some of the run's letters and the fallback has them all. */
function runFont(f: OutlineFont, run: string, fallback: Fallback): OutlineFont {
  if (!fallback || KHMER.test(run) || !missingChars(f, run).length) return f;
  return missingChars(fallback, run).length ? f : fallback;
}

/** Whether `text` needs a fallback font for letters `f` does not have. */
export const needsFallback = (f: OutlineFont, text: string): boolean => missingChars(f, text).some(c => !KHMER.test(c));

/** Shapes one line; glyph positions are in font units from the line's origin. */
function shapeLine(f: OutlineFont, line: string, trackingUnits: number, fallback?: Fallback): Placed[] {
  const glyphs: Placed[] = [];
  let pen = 0, offset = 0;
  for (const run of runs(line)) {
    const font = runFont(f, run, fallback), k = f.upem / font.upem;
    const buf = new font.hb.Buffer();
    buf.addText(run);
    buf.guessSegmentProperties();
    if (KHMER.test(run)) buf.setLanguage('km');
    font.hb.shape(font.font, buf);
    const infos = buf.getGlyphInfos(), pos = buf.getGlyphPositions();
    for (let i = 0; i < infos.length; i++) {
      const info = infos[i], p = pos[i];
      // Clusters are UTF-16 indices into this run.
      glyphs.push({ cluster: offset + info.cluster, gid: info.codepoint, x: pen + p.xOffset * k, y: p.yOffset * k, font, k });
      pen += p.xAdvance * k;
      const next = infos[i + 1];
      if (trackingUnits && (!next || next.cluster !== info.cluster)) pen += trackingUnits;
    }
    offset += run.length;
  }
  return glyphs;
}

/** A placed glyph's outline, its points mapped from the main font's units by `map`. */
const drawPlaced = (g: Placed, map: (x: number, y: number) => Point): Subpath[] => g.font.draw(g.gid, (x, y) => map(g.x + x * g.k, g.y + y * g.k));

function bboxOfAll(list: Subpath[][]): BBox | null {
  let b: BBox | null = null;
  for (const s of list) {
    const x = subpathsBBox(s);
    if (x) b = b ? { x0: Math.min(b.x0, x.x0), y0: Math.min(b.y0, x.y0), x1: Math.max(b.x1, x.x1), y1: Math.max(b.y1, x.y1) } : x;
  }
  return b;
}

/** Ink height of a short string in font units, from its outlines. */
export function inkHeightUnits(f: OutlineFont, text: string, fallback?: Fallback): number {
  const missing = missingChars(f, text, fallback);
  if (missing.length) throw new OutlineError('missing', missing.join(' '));
  const b = bboxOfAll(shapeLine(f, text, 0, fallback).map(g => drawPlaced(g, (x, y) => [x, -y])));
  return b ? b.y1 - b.y0 : 0;
}

/**
 * Lays out `input.text` line by line and returns every glyph's outline in mm, scaled so the reference glyph's
 * ink is exactly `refHeight` mm tall. Characters the font does not have stop the conversion rather than
 * coming out as empty boxes.
 */
export function outlineText(f: OutlineFont, input: OutlineInput, fallback?: Fallback): OutlineResult {
  const refUnits = inkHeightUnits(f, input.refGlyph, fallback);
  if (!(refUnits > 0)) throw new OutlineError('ref-blank');
  const scale = input.refHeight / refUnits;
  const tracking = (input.tracking ?? 0) / scale;
  const missing = missingChars(f, input.text, fallback);
  if (missing.length) throw new OutlineError('missing', missing.join(' '));
  const lines = input.text.split(/\r?\n/).map(l => l.replace(/\s+$/, ''));
  const blocks = lines.map((line, n) => {
    const glyphs: OutlineGlyph[] = shapeLine(f, line, tracking, fallback)
      .map(g => ({ line: n, cluster: g.cluster, subpaths: drawPlaced(g, (x, y) => [x * scale, -y * scale]) }))
      .filter(g => g.subpaths.length);
    return { glyphs, box: bboxOfAll(glyphs.map(g => g.subpaths)) };
  });
  const width = Math.max(0, ...blocks.map(b => (b.box ? b.box.x1 - b.box.x0 : 0)));
  const out: OutlineGlyph[] = [];
  let y = 0;
  for (const b of blocks) {
    if (!b.box) { y += input.refHeight + input.lineGap; continue; }
    const w = b.box.x1 - b.box.x0;
    const dx = (input.align === 'center' ? (width - w) / 2 : input.align === 'right' ? width - w : 0) - b.box.x0, dy = y - b.box.y0;
    for (const g of b.glyphs) out.push({ ...g, subpaths: g.subpaths.map(s => ({ closed: s.closed, nodes: s.nodes.map(nd => moveNode(nd, dx, dy)) })) });
    y += b.box.y1 - b.box.y0 + input.lineGap;
  }
  if (!out.length) throw new OutlineError('blank');
  const all = bboxOfAll(out.map(g => g.subpaths))!;
  return {
    glyphs: out, width: all.x1 - all.x0, height: all.y1 - all.y0, scale,
    refMeasured: flatHeight(f, input.refGlyph, scale, fallback), lines: lines.filter(l => l.trim()).length
  };
}

const mv = (p: Point, dx: number, dy: number): Point => [p[0] + dx, p[1] + dy];
function moveNode(n: VNode, dx: number, dy: number): VNode {
  return { p: mv(n.p, dx, dy), ...(n.i ? { i: mv(n.i, dx, dy) } : {}), ...(n.o ? { o: mv(n.o, dx, dy) } : {}) };
}

/** The reference glyph drawn again at the final scale and measured on its flattened outline, independently of the exact bounds used to scale. */
function flatHeight(f: OutlineFont, text: string, scale: number, fallback?: Fallback): number {
  const ys = shapeLine(f, text, 0, fallback).flatMap(g => drawPlaced(g, (x, y) => [x * scale, -y * scale])).flatMap(s => flatten(s, 0.005)).map(p => p[1]);
  return ys.length ? Math.max(...ys) - Math.min(...ys) : 0;
}
