// @vitest-environment node
import { readFileSync } from 'node:fs';
import * as hb from 'harfbuzzjs';
import { describe, expect, it } from 'vitest';
import { buildParts } from '../../src/engines/geometry-engine/parts';
import { placeTransform } from '../../src/engines/geometry-engine/geometry';
import { nest } from '../../src/engines/nesting-engine/nest';
import { arrangeRows, type RowOptions } from '../../src/engines/nesting-engine/rows';
import { buildCut } from '../../src/engines/toolpath-engine/cut';
import { clearanceFor } from '../../src/engines/toolpath-engine/clearance';
import { validateSheet } from '../../src/engines/toolpath-engine/validate';
import { outlineText, openFont } from '../../src/engines/text-engine/outline';
import { unionPolygons } from '../../src/engines/vector-engine/boolean';
import { flatten } from '../../src/engines/vector-engine/path';
import { cornerZones, defaultSettings, nestingStart } from '../../src/features/nesting/model';
import type { Part, PlacedItem, Polygon, Rect, StartSpec, Stroke } from '../../src/types/geometry';
import { closePasses, crossings } from './crossings';
import { box, placed, rectPart } from './helpers';
import type { CutOrder } from '../../src/types/project';

const font = openFont(hb, readFileSync('public/fonts/RiebCNC-Khmer-Regular.ttf'));

function khmerParts(text: string, refHeight: number, f = font): Part[] {
  const r = outlineText(f, { text, refGlyph: 'ក', refHeight, align: 'left', lineGap: 20 });
  const polys = r.glyphs.flatMap(g => g.subpaths.filter(s => s.closed).map(s => flatten(s, 0.1)));
  return buildParts(unionPolygons(polys, 'nonzero')).parts;
}

const rowOptions = (o: Partial<RowOptions> = {}): RowOptions => ({
  tolerance: 20, align: 'bottom', order: 'height', fillGaps: false, tight: true,
  sheetW: 1000, sheetH: 480, gap: 5, margin: 8, startBox: null, zones: [], ...o
});

function sheetsOf(parts: Part[], o: RowOptions): PlacedItem[][] {
  return arrangeRows(parts, o).sheets.map(sheet => sheet.map(p => {
    const t = placeTransform(p.deg, p.tx, p.ty), move = (c: Polygon) => c.map(t);
    const part = parts[p.idx];
    return { outers: part.outers.map(move), holes: part.holes.map(move), area: part.area };
  }));
}

const TEXTS = ['ទឹកដោះគោស្រស់ ព្រះវិហារ', 'សួស្តីឆ្នាំថ្មី ព្រះរាជាណាចក្រកម្ពុជា', 'ផ្ទាំងហាងលក់ទំនិញ ស្រុកខ្មែរ'];
const ORDERS: CutOrder[] = ['shortest', 'rows', 'columns', 'snake'];
// Clamps in the two bottom corners, as on the machine.
const CLAMPS: Rect[] = [{ x: 0, y: 420, w: 70, h: 60 }, { x: 930, y: 420, w: 70, h: 60 }];

// What the app keeps between a move and a letter at the usual 5 mm gap.
const CLEAR = clearanceFor(5);

const bridgeIssues = (items: PlacedItem[], stroke: Stroke, start: StartSpec, zones: Rect[], closed: boolean) =>
  validateSheet({ sheet: 0, items, stroke, start, sheetW: 1000, sheetH: 480, zones, gap: 5, margin: 8, mode: 'auto', closed })
    .filter(i => i.code === 'bridge-crosses' || i.code === 'bridge-close');

/** Arranges the text in rows, cuts every sheet in every order, and lists every move through or close to a letter. */
function check(text: string, refHeight: number, o: Partial<RowOptions>, start: StartSpec, returnHome: boolean): string[] {
  const report: string[] = [];
  const opts = rowOptions(o);
  sheetsOf(khmerParts(text, refHeight), opts).forEach((items, sheet) => {
    for (const order of ORDERS) {
      const stroke = buildCut(items, start, opts.zones, { order, returnHome }, CLEAR);
      const found = crossings(items, stroke.path);
      const close = closePasses(items, stroke.bridges, CLEAR);
      const where = `sheet ${sheet + 1}, ${order}`;
      if (found.length) report.push(`${where}: ${found.length} moves through letters, e.g. ${found.slice(0, 2).map(c => `[${c.from.map(v => v.toFixed(1))}]→[${c.to.map(v => v.toFixed(1))}] through piece ${c.piece}`).join('; ')}`);
      if (close.length) report.push(`${where}: ${close.length} moves within ${CLEAR} mm of a letter, e.g. ${close.slice(0, 2).map(c => `[${c.from.map(v => v.toFixed(1))}]→[${c.to.map(v => v.toFixed(1))}] ${c.distance.toFixed(2)} mm from piece ${c.piece}`).join('; ')}`);
      if (stroke.unlinked) report.push(`${where}: ${stroke.unlinked} outlines not reached`);
      // The export check agrees: nothing to report on a clean path.
      const issues = bridgeIssues(items, stroke, start, opts.zones, order === 'shortest' || returnHome);
      if (issues.length) report.push(`${where}: the export check reports ${issues.map(i => i.code).join(', ')}`);
    }
  });
  return report;
}

describe('the wire never runs through another letter, nor close enough to melt a mark into it', () => {
  for (const text of TEXTS) {
    it(`“${text}” in rows, every cut order`, () => {
      expect(check(text, 120, {}, { x: 0, y: 0 }, true)).toEqual([]);
    });
  }

  it('at other sizes and row settings, with clamps and a start box, going home or not', () => {
    const start: StartSpec = { box: { x: 0, y: 0, w: 30, h: 30 } };
    const report = [
      ...check(TEXTS[0], 60, { align: 'top', fillGaps: true }, { x: 0, y: 0 }, false),
      ...check(TEXTS[1], 180, { tight: false, align: 'center' }, { x: 0, y: 0 }, true),
      ...check(TEXTS[2], 90, { zones: CLAMPS, startBox: start.box }, start, true),
      ...check(TEXTS[0] + ' ' + TEXTS[2], 100, { zones: CLAMPS, order: 'file' }, { x: 0, y: 0 }, false)
    ];
    expect(report).toEqual([]);
  });
});

describe('an announcement in three fonts, laid out freely as the app does by default', () => {
  // Each line its own design, as the text tool makes them: a Muol title, two lines in Muol Light, three in Battambang.
  const khmer = (f: string) => openFont(hb, readFileSync(`public/fonts/khmer/${f}`));
  const muol = khmer('khmerosmuol.ttf'), light = khmer('khmerosmuollight.ttf'), battambang = khmer('khmerosbattambang.ttf');
  const lines: [string, typeof font, number][] = [
    ['អបអរសាទរ', muol, 150],
    ['ពិធីបើកបវេសនកាលឆ្នាំសិក្សា ២០២៦-២០២៧ និងវគ្គតម្រង់ទិស', light, 90],
    ['ជូនដល់គរុនិស្សិតកិច្ចព្រមព្រៀងកម្រិតមូលដ្ឋាន (BA+1)', light, 90],
    ['វិទ្យាស្ថានគរុកោសល្យរាជធានីភ្នំពេញ', battambang, 75],
    ['ថ្ងៃពុធ ៩រោច ខែអស្សុជ ឆ្នាំមមី អដ្ឋស័ក ព.ស.២៥៧០', battambang, 75],
    ['រាជធានីភ្នំពេញ ថ្ងៃទី៤ ខែវិច្ឆិកា ឆ្នាំ២០២៦', battambang, 75]
  ];

  it('never runs through or close to a letter, in any cut order, with the default clamps and start box', async () => {
    const parts = lines.flatMap(([text, f, h]) => khmerParts(text, h, f));
    const s = defaultSettings(), zones = cornerZones(s), { box, start } = nestingStart(s, zones);
    // Packed tight, turned every way: rows and columns of such a layout run in and out of one another.
    const { sheets } = await nest(parts, { sheetW: s.sheetW, sheetH: s.sheetH, gap: s.gap, margin: s.margin, angles: s.angles, seconds: 1, startBox: box, zones, fill: s.fill });
    const report: string[] = [];
    sheets.slice(0, 2).forEach((sheet, n) => {
      const items = sheet.map(p => {
        const t = placeTransform(p.deg, p.tx, p.ty), part = parts[p.idx];
        return { outers: part.outers.map(c => c.map(t)), holes: part.holes.map(c => c.map(t)), area: part.area };
      });
      for (const order of ORDERS) {
        const stroke = buildCut(items, start, zones, { order, returnHome: true }, CLEAR);
        const where = `sheet ${n + 1}, ${order}`;
        const through = crossings(items, stroke.path).length, close = closePasses(items, stroke.bridges, CLEAR).length;
        if (through || close || stroke.unlinked) report.push(`${where}: ${through} through, ${close} close, ${stroke.unlinked} not reached`);
        const issues = bridgeIssues(items, stroke, start, zones, true);
        if (issues.length) report.push(`${where}: the export check reports ${issues.map(i => i.code).join(', ')}`);
      }
    });
    expect(report).toEqual([]);
  }, 120000);
});

describe('the export check', () => {
  const ring: PlacedItem = { outers: [box(100, 100, 100, 100)], holes: [box(130, 130, 40, 40)], area: 8400 };
  const a = placed(rectPart(40, 40, 20, 140)), b = placed(rectPart(40, 40, 260, 140));
  const stroke = (bridges: [number, number][][]): Stroke => ({ path: [[0, 0]], bridges: bridges as Stroke['bridges'], unlinked: 0, order: [] });
  const issues = (s: Stroke, code: string) => validateSheet({ sheet: 0, items: [a, ring, b], stroke: s, start: { x: 0, y: 0 }, sheetW: 1000, sheetH: 480, zones: [], gap: 5, margin: 8, mode: 'keep', closed: false })
    .filter(i => i.code === code);
  const errors = (s: Stroke) => issues(s, 'bridge-crosses');

  it('refuses a move through another piece as an error, so the file cannot be exported', () => {
    const found = errors(stroke([[[60, 160], [260, 160]]]));
    expect(found).toHaveLength(1);
    expect(found[0].severity).toBe('error');
  });

  it('refuses a move that leaves a piece through its own body', () => {
    // From the ring's left edge, across the ring and its hole, out on the right and on to the next piece.
    expect(errors(stroke([[[100, 160], [260, 160]]]))).toHaveLength(1);
  });

  it('allows the slot from a letter’s edge into its own hole, and moves around pieces', () => {
    expect(errors(stroke([[[100, 150], [130, 150]], [[60, 140], [100, 100]], [[200, 200], [260, 180]]]))).toEqual([]);
  });

  it('warns of a move that passes within the safe distance of a piece, without refusing it', () => {
    // Along the ring's top edge, 0.5 mm above it: nothing is cut through, but the hot wire would melt a groove.
    const s = stroke([[[60, 99.5], [260, 99.5]]]);
    expect(errors(s)).toEqual([]);
    const close = issues(s, 'bridge-close');
    expect(close).toHaveLength(1);
    expect(close[0].severity).toBe('warning');
    // 3 mm away is clear of it (the safe distance at a 5 mm gap is 1.5 mm).
    expect(issues(stroke([[[60, 97], [260, 97]]]), 'bridge-close')).toEqual([]);
  });

  it('does not count the stretch where a move leaves the letter it starts from', () => {
    // Straight off the ring's left edge and on to the left piece: it starts on the ring, so being near it there is fine.
    expect(issues(stroke([[[100, 160], [60, 160]]]), 'bridge-close')).toEqual([]);
    // But running off along the edge it starts from would melt a groove into it.
    expect(issues(stroke([[[100, 150], [99.4, 110]]]), 'bridge-close')).toHaveLength(1);
  });
});
