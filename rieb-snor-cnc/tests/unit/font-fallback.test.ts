// @vitest-environment node
import { readFileSync } from 'node:fs';
import * as hb from 'harfbuzzjs';
import { describe, expect, it } from 'vitest';
import { missingChars, needsFallback, openFont, outlineText } from '../../src/engines/text-engine/outline';

const open = (path: string) => openFont(hb, readFileSync(`public/${path}`));
// Battambang Bold has Khmer letters and digits but no English letters; Roboto Bold has English letters only.
const khmer = open('fonts/khmer/battambang-bold.ttf');
const english = open('fonts/latin/roboto-bold.ttf');
const input = { refGlyph: 'ក', refHeight: 120, align: 'left' as const, lineGap: 20 };

describe('English letters in a Khmer font without them', () => {
  it('are reported missing with no fallback font', () => {
    expect(needsFallback(khmer, 'Examination')).toBe(true);
    expect(needsFallback(khmer, 'សួស្តី ២០២៦')).toBe(false);
    expect(() => outlineText(khmer, { ...input, text: 'Examination' })).toThrow(/missing/);
  });

  it('are set in the fallback font, at the Khmer font’s size', () => {
    expect(missingChars(khmer, 'Examination', english)).toEqual([]);
    const r = outlineText(khmer, { ...input, text: 'Examination 2026' }, english);
    expect(r.glyphs.length).toBe(15);
    // The reference letter is still the Khmer font's ក, so the scale is the Khmer text's scale.
    expect(r.refMeasured).toBeCloseTo(120, 0);
    // At the same em size, a capital of Roboto is a little smaller than ក of Battambang Bold: a sensible height.
    expect(r.height).toBeGreaterThan(60);
    expect(r.height).toBeLessThan(200);
  });

  it('keep Khmer in the Khmer font when mixed on one line', () => {
    const r = outlineText(khmer, { ...input, text: 'ប្រឡង Exam' }, english);
    const plain = outlineText(khmer, { ...input, text: 'ប្រឡង' });
    expect(r.glyphs.length).toBe(plain.glyphs.length + 4);
    expect(r.width).toBeGreaterThan(plain.width);
  });

  it('a Khmer letter is never taken from the fallback', () => {
    expect(missingChars(english, 'ក', english)).toEqual(['ក']);
  });
});
