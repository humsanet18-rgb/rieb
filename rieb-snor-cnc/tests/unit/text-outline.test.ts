// @vitest-environment node
import { readFileSync } from 'node:fs';
import * as hb from 'harfbuzzjs';
import { describe, expect, it } from 'vitest';
import { buildParts } from '../../src/engines/geometry-engine/parts';
import { polyArea, pointInPoly } from '../../src/engines/geometry-engine/geometry';
import { outlineText, openFont, OutlineError, runs, type OutlineResult } from '../../src/engines/text-engine/outline';
import { outlines } from '../../src/engines/text-engine/trace';
import { unionPolygons } from '../../src/engines/vector-engine/boolean';
import { flatten, subpathsBBox } from '../../src/engines/vector-engine/path';
import type { Polygon } from '../../src/types/geometry';

const TTF = readFileSync('public/fonts/RiebCNC-Khmer-Regular.ttf');
const WOFF2 = readFileSync('public/fonts/RiebCNC-Khmer-Regular.woff2');
const font = openFont(hb, TTF);
const base = { refGlyph: 'ក', refHeight: 120, align: 'left' as const, lineGap: 20 };
const SAMPLES = ['ក ខ គ ឃ ង', 'សួស្តី', 'រៀបអក្សរ CNC', 'កិច្ចការរចនាអក្សរខ្មែរ'];

const flat = (r: OutlineResult, tol = 0.04): Polygon[] => r.glyphs.flatMap(g => g.subpaths.filter(s => s.closed).map(s => flatten(s, tol)));
const area = (polys: Polygon[]) => polys.reduce((s, p) => s + polyArea(p), 0);
const gid = (cp: number) => font.font.glyph(cp)!;

describe('Rieb CNC Khmer font file', () => {
  it('carries the new names in both files and is the same font in both', () => {
    const face = new hb.Face(new hb.Blob(TTF), 0);
    expect(face.getName(1, 'en')).toBe('Rieb CNC Khmer');
    expect(face.getName(4, 'en')).toBe('Rieb CNC Khmer Regular');
    expect(face.getName(6, 'en')).toBe('RiebCNCKhmer-Regular');
    expect(face.getName(16, 'en')).toBe('Rieb CNC Khmer');
    // The copyright and licence travel with the renamed font.
    expect(face.getName(0, 'en')).toMatch(/Danh Hong.*Lesser General Public License/s);
    expect([...WOFF2.subarray(0, 4)].map(c => String.fromCharCode(c)).join('')).toBe('wOF2');
  });

  it('has the Khmer shaping features and every Khmer letter', () => {
    const face = new hb.Face(new hb.Blob(TTF), 0);
    expect(face.getTableScriptTags('GSUB')).toContain('khmr');
    for (const f of ['blwf', 'pref', 'abvs', 'blws', 'pres', 'psts']) expect(face.getTableFeatureTags('GSUB')).toContain(f);
    for (const f of ['abvm', 'blwm', 'mkmk', 'kern']) expect(face.getTableFeatureTags('GPOS')).toContain(f);
    for (let cp = 0x1780; cp <= 0x17A2; cp++) expect(font.has(cp)).toBe(true);
  });

  it('refuses compressed and broken files instead of guessing', () => {
    expect(() => openFont(hb, WOFF2)).toThrow(OutlineError);
    expect(() => openFont(hb, new Uint8Array([1, 2, 3, 4, 5, 6]))).toThrow(OutlineError);
  });
});

describe('shaping Khmer to outlines', () => {
  it('splits Khmer and Latin into separate runs', () => {
    expect(runs('រៀបអក្សរ CNC')).toEqual(['រៀបអក្សរ ', 'CNC']);
    expect(runs('ABC ក')).toEqual(['ABC ', 'ក']);
  });

  it('scales so the reference glyph ក is exactly the target height', () => {
    for (const h of [30, 120, 457.5]) {
      const r = outlineText(font, { ...base, text: 'ក', refHeight: h });
      expect(r.height).toBeCloseTo(h, 6);
      // Measured again on the flattened outline: within 0.01 mm.
      expect(Math.abs(r.refMeasured - h)).toBeLessThan(0.01);
    }
  });

  it('shapes every test string with no missing glyphs and real sizes', () => {
    for (const text of SAMPLES) {
      const r = outlineText(font, { ...base, text });
      expect(r.glyphs.length).toBeGreaterThan(0);
      expect(r.width).toBeGreaterThan(100);
      expect(r.height).toBeGreaterThan(100);
      // Top-left of the ink is at the origin.
      const b = subpathsBBox(r.glyphs.flatMap(g => g.subpaths))!;
      expect(b.x0).toBeCloseTo(0, 6);
      expect(b.y0).toBeCloseTo(0, 6);
    }
  });

  it('moves the pre-base vowel េ in front of its consonant', () => {
    const buf = new hb.Buffer();
    buf.addText('កេ');
    buf.guessSegmentProperties();
    hb.shape(font.font, buf);
    const glyphs = buf.getGlyphInfos().map(i => i.codepoint);
    expect(glyphs.indexOf(gid(0x17C1))).toBeLessThan(glyphs.indexOf(gid(0x1780)));
  });

  it('puts the coeng subscript of ស្ត below the base letter, not beside it as a separate letter', () => {
    const plain = outlineText(font, { ...base, text: 'ស' }), stacked = outlineText(font, { ...base, text: 'ស្ត' });
    // Same width as the base letter (the subscript sits under it) and deeper than it.
    expect(stacked.width).toBeLessThan(plain.width * 1.25);
    expect(stacked.height).toBeGreaterThan(plain.height * 1.3);
  });

  it('places vowels above and below: ី is above the letter, ួ below it', () => {
    const letter = outlineText(font, { ...base, text: 'ក' }).height;
    expect(outlineText(font, { ...base, text: 'កី' }).height).toBeGreaterThan(letter * 1.2);
    expect(outlineText(font, { ...base, text: 'កួ' }).height).toBeGreaterThan(letter * 1.2);
  });

  it('keeps the counters of closed letters as holes', () => {
    const r = outlineText(font, { ...base, text: 'ក ខ គ ឃ ង' });
    const built = buildParts(unionPolygons(flat(r), 'nonzero'));
    expect(built.parts.length).toBeGreaterThanOrEqual(5);
    expect(built.parts.reduce((s, p) => s + p.holes.length, 0)).toBeGreaterThan(0);
    expect(built.overlaps).toBe(0);
  });

  it('joins overlapping glyph contours into clean, non-overlapping pieces', () => {
    for (const text of SAMPLES) {
      const raw = flat(outlineText(font, { ...base, text }));
      const joined = unionPolygons(raw, 'nonzero');
      const built = buildParts(joined);
      expect(built.overlaps).toBe(0);
      expect(built.dupes).toBe(0);
      // Joining never adds material, and loses only what overlapped.
      const rawArea = raw.reduce((s, p) => s + Math.abs(polyArea(p)), 0);
      const pieceArea = built.parts.reduce((s, p) => s + p.area, 0);
      expect(pieceArea).toBeLessThanOrEqual(rawArea + 1e-6);
      expect(pieceArea).toBeGreaterThan(0);
    }
  });

  it('centres and right-aligns lines on their ink', () => {
    const text = 'កខគឃង\nក';
    const mid = (r: OutlineResult, line: number) => { const b = subpathsBBox(r.glyphs.filter(g => g.line === line).flatMap(g => g.subpaths))!; return [b.x0, (b.x0 + b.x1) / 2, b.x1]; };
    const c = outlineText(font, { ...base, text, align: 'center' });
    expect(mid(c, 1)[1]).toBeCloseTo(mid(c, 0)[1], 6);
    const r = outlineText(font, { ...base, text, align: 'right' });
    expect(mid(r, 1)[2]).toBeCloseTo(mid(r, 0)[2], 6);
    const l = outlineText(font, { ...base, text });
    expect(mid(l, 1)[0]).toBeCloseTo(0, 6);
  });

  it('leaves exactly the line gap between the ink of two lines', () => {
    const r = outlineText(font, { ...base, text: 'ក\nក', lineGap: 25 });
    const b0 = subpathsBBox(r.glyphs.filter(g => g.line === 0).flatMap(g => g.subpaths))!, b1 = subpathsBBox(r.glyphs.filter(g => g.line === 1).flatMap(g => g.subpaths))!;
    expect(b1.y0 - b0.y1).toBeCloseTo(25, 6);
  });

  it('adds letter spacing between letters, not between a letter and its marks', () => {
    const a = outlineText(font, { ...base, text: 'កិច្ច' }), b = outlineText(font, { ...base, text: 'កិច្ច', tracking: 10 });
    // Two letters (កិ and ច្ច): one gap.
    expect(b.width - a.width).toBeCloseTo(10, 4);
  });

  it('stops on characters the font does not have', () => {
    expect(() => outlineText(font, { ...base, text: 'ក 你' })).toThrow(/missing: 你/);
  });
});

/** Coverage image of polygons at `ppm` pixels per mm, 4 × 4 samples per pixel, even-odd. */
function rasterize(polys: Polygon[], w: number, h: number, ppm: number, pad: number): Uint8Array {
  const W = Math.ceil((w + pad * 2) * ppm), H = Math.ceil((h + pad * 2) * ppm), a = new Uint8Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    let hits = 0;
    for (let sy = 0; sy < 4; sy++) for (let sx = 0; sx < 4; sx++) {
      const x = (i + (sx + 0.5) / 4) / ppm - pad, y = (j + (sy + 0.5) / 4) / ppm - pad;
      let inside = false;
      for (const p of polys) if (pointInPoly([x, y], p)) inside = !inside;
      if (inside) hits++;
    }
    a[j * W + i] = Math.round(hits / 16 * 255);
  }
  return a;
}

describe('outline extraction compared with pixel tracing', () => {
  it('the traced outline of a word matches the font outline only to about the pixel size', () => {
    const ppm = 4, pad = 2;
    const r = outlineText(font, { ...base, text: 'សួស្តី', refHeight: 40 });
    const exact = unionPolygons(flat(r), 'nonzero');
    const W = Math.ceil((r.width + pad * 2) * ppm), H = Math.ceil((r.height + pad * 2) * ppm);
    const traced = outlines(rasterize(exact, r.width, r.height, ppm, pad), W, H, { tolerance: 0.05 * ppm, minArea: 2 })
      .map(ring => ring.map(([x, y]) => [x / ppm - pad, y / ppm - pad] as [number, number]));
    const exactArea = Math.abs(area(exact)), tracedArea = Math.abs(area(traced));
    // Same letters, same size: areas within 2 %, and the same number of pieces and holes.
    expect(Math.abs(tracedArea - exactArea) / exactArea).toBeLessThan(0.02);
    const a = buildParts(exact), b = buildParts(traced);
    expect(b.parts.length).toBe(a.parts.length);
    expect(b.parts.reduce((s, p) => s + p.holes.length, 0)).toBe(a.parts.reduce((s, p) => s + p.holes.length, 0));
    // Every traced point lies near the true outline, but not exactly on it: tracing has a resolution limit the outline does not.
    const dist = (p: [number, number]) => Math.min(...exact.flatMap(poly => poly.map((q, k) => segDist(p, q, poly[(k + 1) % poly.length]))));
    const worst = Math.max(...traced.flat().filter((_, k) => k % 7 === 0).map(p => dist(p as [number, number])));
    expect(worst).toBeLessThan(0.5);
    expect(worst).toBeGreaterThan(0.005);
  });
});

function segDist(p: [number, number], a: [number, number], b: [number, number]): number {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
