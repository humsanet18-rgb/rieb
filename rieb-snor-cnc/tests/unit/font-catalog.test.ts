// @vitest-environment node
import { existsSync, readFileSync, statSync } from 'node:fs';
import * as hb from 'harfbuzzjs';
import { describe, expect, it } from 'vitest';
import { openFont, outlineText } from '../../src/engines/text-engine/outline';
import catalog from '../../src/features/text/font-catalog.json';

const LICENSES = readFileSync('public/fonts/khmer/LICENSES.txt', 'utf8');
const ALLOWED = ['OFL-1.1', 'LGPL-2.1-or-later', 'GPL', 'Apache-2.0'];

describe('bundled Khmer fonts', () => {
  it('has unique ids and names, and keeps the ids earlier versions saved', () => {
    expect(catalog.length).toBeGreaterThan(50);
    expect(new Set(catalog.map(c => c.id)).size).toBe(catalog.length);
    expect(new Set(catalog.map(c => c.label)).size).toBe(catalog.length);
    for (const id of ['battambang-400', 'battambang-700', 'moul-400']) expect(catalog.map(c => c.id)).toContain(id);
  });

  it('ships only openly licensed fonts, each with its notice', () => {
    for (const c of catalog) {
      expect(ALLOWED).toContain(c.licence);
      expect(LICENSES).toContain(`(${c.file.split('/').pop()})`);
    }
    expect(LICENSES).toContain('SIL OPEN FONT LICENSE Version 1.1');
  });

  it('every font opens and sets Khmer with its own outlines', () => {
    for (const c of catalog) {
      const path = `public/${c.file}`;
      expect(existsSync(path), path).toBe(true);
      expect(statSync(path).size).toBeLessThan(4_000_000);
      const font = openFont(hb, readFileSync(path));
      for (const cp of [0x1780, 0x1781, 0x179F, 0x17D2, 0x17B6]) expect(font.has(cp), `${c.label} U+${cp.toString(16)}`).toBe(true);
      const r = outlineText(font, { text: 'សួស្តី', refGlyph: 'ក', refHeight: 100, align: 'left', lineGap: 20 });
      expect(r.glyphs.length, c.label).toBeGreaterThan(0);
    }
  });
});
