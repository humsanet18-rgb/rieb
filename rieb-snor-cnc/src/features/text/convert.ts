import { needsFallback, outlineText, OutlineError, type OutlineResult } from '../../engines/text-engine/outline';
import { unionPolygons } from '../../engines/vector-engine/boolean';
import { flatten } from '../../engines/vector-engine/path';
import type { Polygon } from '../../types/geometry';
import { fallbackFont } from './font-info';
import { canOutline, outlineFont } from './outline-fonts';
import { glyphForFont, renderText, TextRenderError, type FontChoice, type TextRenderResult } from './render';

export interface ConvertInput {
  text: string; font: FontChoice; refGlyph: string; refHeight: number;
  align: 'left' | 'center' | 'right'; lineGap: number; tracking: number;
}

/** Outline errors in the words the text screens already use. */
export function asRenderError(e: unknown): unknown {
  if (!(e instanceof OutlineError)) return e;
  if (e.code === 'missing') return new TextRenderError('missing', e.detail);
  return new TextRenderError(e.code === 'font-compressed' ? 'font-bad' : e.code === 'ref-blank' ? 'ref-blank' : e.code === 'blank' ? 'blank' : 'font-bad');
}

/** The font's own outlines for the text, laid out and scaled, or an error the text screens can show. */
export async function shapeOutlines(input: ConvertInput): Promise<OutlineResult> {
  try {
    const font = await outlineFont(input.font), refGlyph = glyphForFont(input.font, input.refGlyph);
    // English letters the font lacks come from a bundled English font, as in a browser; otherwise they are reported missing.
    const extra = needsFallback(font, input.text + refGlyph) ? fallbackFont(input.font) : undefined;
    const fallback = extra && extra.id !== input.font.id ? await outlineFont(extra).catch(() => null) : null;
    return outlineText(font, { text: input.text, refGlyph, refHeight: input.refHeight, align: input.align, lineGap: input.lineGap, tracking: input.tracking }, fallback);
  } catch (e) {
    throw asRenderError(e);
  }
}

/** Closed outlines of shaped glyphs, flattened to the cutting tolerance; overlaps joined when asked. */
export function glyphPolygons(r: OutlineResult, join: boolean): Polygon[] {
  const polys = r.glyphs.flatMap(g => g.subpaths.filter(s => s.closed).map(s => flatten(s)));
  return join ? unionPolygons(polys, 'nonzero') : polys;
}

/**
 * Khmer or English text to closed outlines in mm. Fonts with a readable file use their real outlines and the parts that
 * overlap are joined; other fonts (installed on the computer, or WOFF uploads) are traced from the browser's rendering.
 */
export async function textToRings(input: ConvertInput, onProgress?: (done: number, total: number) => void): Promise<TextRenderResult> {
  if (canOutline(input.font)) {
    const r = await shapeOutlines(input);
    return { rings: glyphPolygons(r, true), pxPerMm: 0, refMeasured: r.refMeasured, lines: r.lines, method: 'outline' };
  }
  return renderText({ text: input.text, font: input.font, refGlyph: glyphForFont(input.font, input.refGlyph), refHeight: input.refHeight, align: input.align, lineGap: input.lineGap }, onProgress);
}
