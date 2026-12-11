// @vitest-environment node
import { existsSync, readFileSync, statSync } from 'node:fs';
import * as hb from 'harfbuzzjs';
import { describe, expect, it } from 'vitest';
import { openFont, outlineText } from '../../src/engines/text-engine/outline';
import khmerCatalog from '../../src/features/text/font-catalog.json';
import catalog from '../../src/features/text/font-catalog-latin.json';

const LICENSES = readFileSync('public/fonts/latin/LICENSES.txt', 'utf8');

describe('bundled English fonts', () => {
  it('has unique ids and names that never clash with the Khmer fonts', () => {
    expect(catalog.length).toBeGreaterThan(30);
    const ids = [...catalog, ...khmerCatalog].map(c => c.id), labels = [...catalog, ...khmerCatalog].map(c => c.label);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(labels).size).toBe(labels.length);
    for (const c of catalog) expect(c.id).toMatch(/^en-/);
  });

  it('ships only openly licensed fonts, each with its notice', () => {
    for (const c of catalog) {
      expect(['OFL-1.1', 'Apache-2.0']).toContain(c.licence);
      expect(LICENSES).toContain(`(${c.file.split('/').pop()})`);
    }
  });

  it('every font opens and sets English, measured on H, with its own outlines', () => {
    for (const c of catalog) {
      const path = `public/${c.file}`;
      expect(existsSync(path), path).toBe(true);
      expect(statSync(path).size).toBeLessThan(1_000_000);
      const font = openFont(hb, readFileSync(path));
      const r = outlineText(font, { text: 'OPEN 24h\nCafe', refGlyph: 'H', refHeight: 100, align: 'center', lineGap: 20 });
      expect(r.glyphs.length, c.label).toBeGreaterThan(0);
      expect(r.refMeasured, c.label).toBeCloseTo(100, 0);
    }
  });
});
