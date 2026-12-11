import catalog from '../../text/font-catalog.json';
import latinCatalog from '../../text/font-catalog-latin.json';
import { outlineText, type OutlineFont } from '../../../engines/text-engine/outline';
import { buildParts } from '../../../engines/geometry-engine/parts';
import { glyphPolygons } from '../../text/convert';
import { outlineFont } from '../../text/outline-fonts';
import { BUNDLED_FONTS, DEFAULT_FONT_ID, type FontChoice } from '../../text/render';
import type { CheckDef } from '../types';
import { appUrl, fail, fetchStatus, pass, plural, skip } from './util';

const CORE = BUNDLED_FONTS.filter(f => !f.lazy && f.file);
const fontById = (id: string): FontChoice => BUNDLED_FONTS.find(f => f.id === id)!;
const DOTTED = 0x25cc;

/** Glyph ids HarfBuzz chose for a Khmer string, the way the text engine shapes it. */
function glyphIds(f: OutlineFont, text: string): number[] {
  const buf = new f.hb.Buffer();
  buf.addText(text);
  buf.guessSegmentProperties();
  buf.setLanguage('km');
  f.hb.shape(f.font, buf);
  return buf.getGlyphInfos().map(i => i.codepoint);
}

/** Words that exercise Khmer shaping: subscripts (coeng), double subscripts, the pre-base subscript RO, split vowels, signs, digits. */
const SAMPLES: [string, string][] = [
  ['ក្ស', 'coeng subscript'], ['ស្ត្រី', 'two subscripts and a vowel'], ['ព្រះ', 'pre-base subscript RO and visarga'], ['កៅ', 'split vowel'],
  ['ឡើង', 'vowel above and around'], ['ញ៉ាំ', 'musikatoan with vowel and nikahit'], ['ស៊ី', 'triisap with vowel above'], ['ឪពុក', 'independent vowel'],
  ['ព្រះរាជាណាចក្រកម្ពុជា', 'a long word with every kind'], ['១២៣៤៥', 'Khmer digits'], ['រៀបអក្សរ', 'the app’s own name']
];

const refInput = (h: number) => ({ text: 'ក', refGlyph: 'ក', refHeight: h, align: 'left' as const, lineGap: 10, tracking: 0 });

export const khmerChecks: CheckDef[] = [
  {
    id: 'khmer.ui-fonts', category: 'khmer', kind: 'auto', title: 'audit.c.uiFonts', severity: 'high', component: 'src/app/main.tsx (@fontsource), src/styles',
    explain: 'The fonts the interface itself uses to show Khmer (Battambang for text, Moul for the name), and the two default cutting fonts, are loaded by the browser.',
    recommend: 'If a face does not load, the deployment is missing its font files or the Content-Security-Policy blocks font-src.',
    timeout: 20000,
    run: async () => {
      if (!document.fonts?.load) return skip('This browser cannot report loaded fonts.');
      const faces = [['Battambang', 'interface text'], ['Moul', 'the app name'], ...CORE.map(f => [f.family, `cutting font ${f.label}`])];
      const ev: string[] = [], bad: string[] = [];
      for (const [family, use] of faces) {
        const loaded = await document.fonts.load(`16px "${family}"`, 'ក').catch(() => []);
        const ok = loaded.length > 0 || document.fonts.check(`16px "${family}"`, 'ក');
        ev.push(`${ok ? '✓' : '✗'} ${family} (${use})`);
        if (!ok) bad.push(family);
      }
      return bad.length ? fail(`Khmer faces not available: ${bad.join(', ')}.`, ev) : pass(`All ${faces.length} Khmer faces are loaded.`, ev);
    }
  },
  {
    id: 'khmer.font-files', category: 'khmer', kind: 'auto', title: 'audit.c.fontFiles', severity: 'medium', component: 'public/fonts, src/features/text/font-catalog.json, font-catalog-latin.json',
    explain: `Asks the server for every bundled Khmer and English font file (${catalog.length + latinCatalog.length + CORE.length}), without downloading them. A missing file means that font cannot be chosen offline or converted.`,
    recommend: 'Run scripts/bundle-fonts.py and scripts/bundle-latin-fonts.py and deploy again; check that public/fonts/khmer and public/fonts/latin are in the output.',
    timeout: 60000,
    run: async () => {
      const files = [...CORE.map(f => ({ label: f.label, file: f.file! })), ...[...catalog, ...latinCatalog].map(c => ({ label: c.label, file: c.file }))];
      const results: { label: string; file: string; status: number; error?: string }[] = [];
      let next = 0;
      const worker = async () => {
        while (next < files.length) {
          const f = files[next++];
          const r = await fetchStatus(appUrl(f.file), { method: 'HEAD', cache: 'no-store' });
          results.push({ ...f, status: r.status, error: r.error });
        }
      };
      await Promise.all(Array.from({ length: 8 }, worker));
      const bad = results.filter(r => r.status !== 200);
      if (bad.length && !navigator.onLine) return skip('Offline: the font files could not be asked for.');
      return bad.length
        ? fail(`${plural(bad.length, 'font file')} of ${files.length} missing.`, bad.map(r => `✗ ${r.label}: ${r.file} → ${r.status || r.error}`))
        : pass(`All ${files.length} bundled font files are on the server.`);
    }
  },
  {
    id: 'khmer.shaping', category: 'khmer', kind: 'auto', title: 'audit.c.shaping', severity: 'high', component: 'src/engines/text-engine/outline.ts',
    explain: 'Shapes difficult Khmer words with HarfBuzz in each default cutting font and checks that every character got a real glyph: no empty box (.notdef) and no dotted circle ◌ (a broken cluster).',
    recommend: 'A failure means the font lacks a glyph or a shaping rule; choose another font for that text.',
    timeout: 30000,
    run: async () => {
      const ev: string[] = [];
      let bad = 0;
      for (const f of CORE) {
        const font = await outlineFont(f), dotted = font.font.nominalGlyph(DOTTED);
        for (const [word, what] of SAMPLES) {
          const ids = glyphIds(font, word), notdef = ids.filter(g => g === 0).length, circles = dotted ? ids.filter(g => g === dotted).length : 0;
          const ok = !notdef && !circles && ids.length > 0;
          if (!ok) bad++;
          ev.push(`${ok ? '✓' : '✗'} ${f.label} · ${word} (${what}): ${ids.length} glyphs${notdef ? `, ${notdef} empty` : ''}${circles ? `, ${circles} ◌` : ''}`);
        }
      }
      return bad ? fail(`${plural(bad, 'word')} did not shape cleanly.`, ev) : pass(`${SAMPLES.length} difficult words shape cleanly in ${plural(CORE.length, 'font')}.`, ev);
    }
  },
  {
    id: 'khmer.invalid', category: 'khmer', kind: 'auto', title: 'audit.c.invalid', severity: 'high', component: 'src/features/text/convert.ts, src/engines/text-engine/outline.ts',
    explain: 'A vowel or sign typed without its consonant (for example ា alone, or a stray sign after a space) is invalid Khmer. HarfBuzz then inserts a dotted circle ◌. This checks whether the conversion stops with a message or turns the ◌ into a shape that would be cut.',
    recommend: 'Detect the dotted circle after shaping and stop the conversion with the position of the stray mark (roadmap item 2.2), instead of producing a cuttable ◌.',
    timeout: 20000,
    run: async () => {
      const f = fontById(DEFAULT_FONT_ID), font = await outlineFont(f), dotted = font.font.nominalGlyph(DOTTED);
      if (!dotted) return skip(`${f.label} has no dotted-circle glyph, so it cannot appear.`);
      const ev: string[] = [];
      let cut = 0;
      for (const text of ['ា', 'ក ិ', 'ំ']) {
        const ids = glyphIds(font, text), circles = ids.filter(g => g === dotted).length;
        let shapes = 0;
        try { shapes = glyphPolygons(outlineText(font, { ...refInput(100), text }), true).length; } catch (e) { ev.push(`“${text}”: conversion stopped (${e instanceof Error ? e.message : String(e)})`); continue; }
        if (circles && shapes) cut++;
        ev.push(`“${text}”: ${circles} ◌ inserted by shaping; conversion produced ${plural(shapes, 'closed outline')}${circles && shapes ? ' — the ◌ would be cut' : ''}`);
      }
      return cut ? fail(`${plural(cut, 'invalid sample')} of 3 convert into a dotted circle that would be cut, with no warning.`, ev) : pass('Invalid sequences do not produce cuttable dotted circles.', ev);
    }
  },
  {
    id: 'khmer.ref-height', category: 'khmer', kind: 'auto', title: 'audit.c.refHeight', severity: 'critical', component: 'src/engines/text-engine/outline.ts (outlineText)',
    explain: 'The size of cut letters is set by the height of a reference letter (ក). This converts ក at 10, 120 and 600 mm in each default font and measures the result independently on the flattened outline.',
    recommend: 'Any error here means letters come out the wrong size on the machine; do not cut until it is fixed.',
    timeout: 30000,
    run: async () => {
      const ev: string[] = [];
      let worst = 0;
      for (const f of CORE) {
        const font = await outlineFont(f);
        for (const h of [10, 120, 600]) {
          const r = outlineText(font, refInput(h)), err = Math.abs(r.refMeasured - h);
          worst = Math.max(worst, err / h);
          ev.push(`${f.label}: ក at ${h} mm measures ${r.refMeasured.toFixed(4)} mm (${err < 0.0005 ? 'exact' : `off by ${err.toFixed(4)} mm`})`);
        }
      }
      return worst <= 1e-4 ? pass(`Reference height is exact in ${plural(CORE.length, 'font')} at 10, 120 and 600 mm (within 0.01 %).`, ev) : fail(`Reference height is off by up to ${(worst * 100).toFixed(3)} %.`, ev);
    }
  },
  {
    id: 'khmer.multi-font', category: 'khmer', kind: 'auto', title: 'audit.c.multiFont', severity: 'medium', component: 'src/features/text/convert.ts',
    explain: 'One design often mixes fonts. The same word is converted in each default font at the same reference height; each must use its own outlines (different widths) while keeping the reference letter at the same height.',
    recommend: 'If two fonts give the same outline, the font choice is being lost on the way to the engine.',
    timeout: 30000,
    run: async () => {
      const ev: string[] = [], widths: number[] = [];
      for (const f of CORE) {
        const font = await outlineFont(f), r = outlineText(font, { ...refInput(100), text: 'សួស្តី' });
        widths.push(r.width);
        ev.push(`${f.label}: សួស្តី ${r.width.toFixed(2)} × ${r.height.toFixed(2)} mm, ក = ${r.refMeasured.toFixed(3)} mm`);
      }
      const distinct = new Set(widths.map(w => w.toFixed(2))).size === widths.length;
      return distinct ? pass(`${plural(CORE.length, 'font')} give their own outlines at the same reference height.`, ev) : fail('Different fonts produced identical outlines.', ev);
    }
  },
  {
    id: 'khmer.curves', category: 'khmer', kind: 'auto', title: 'audit.c.curves', severity: 'high', component: 'src/features/text/convert.ts, src/engines/geometry-engine/parts.ts',
    explain: 'Converts Khmer text to cutting outlines and joins them, as Convert to curves does: every outline must be closed with area, a letter with a counter (០) must keep its hole, and a word with a subscript (ឆ្នាំ) must become whole pieces.',
    recommend: 'Lost holes or open outlines mean wrong foam letters; check the join step (unionPolygons) and the piece builder.',
    timeout: 30000,
    run: async () => {
      const font = await outlineFont(fontById(DEFAULT_FONT_ID)), ev: string[] = [];
      let ok = true;
      for (const [text, holes] of [['០', 1], ['ឆ្នាំ', null]] as const) {
        const polys = glyphPolygons(outlineText(font, { ...refInput(100), text }), true);
        const open = polys.filter(p => p.length < 3).length, parts = buildParts(polys).parts;
        const h = parts.reduce((n, p) => n + p.holes.length, 0);
        const good = !open && parts.length > 0 && (holes === null || h === holes);
        ok &&= good;
        ev.push(`${good ? '✓' : '✗'} ${text}: ${plural(polys.length, 'outline')}, ${plural(parts.length, 'piece')}, ${plural(h, 'hole')}${open ? `, ${open} open` : ''}`);
      }
      return ok ? pass('Khmer text converts to closed, joined pieces with their holes.', ev) : fail('Converted text has open outlines or lost holes.', ev);
    }
  }
];

