import { describe, expect, it } from 'vitest';
import { buildParts } from '../../src/engines/geometry-engine/parts';
import { polyArea } from '../../src/engines/geometry-engine/geometry';
import {
  addItems, arrangeItems, cleanItems, documentToSVG, emptyDocument, findTop, itemBBox, joinItems, pathItem, separateItems, toPolygons
} from '../../src/engines/vector-engine/document';
import { unionPolygons } from '../../src/engines/vector-engine/boolean';
import { ellipse, rectangle, segment } from '../../src/engines/vector-engine/shapes';
import { readDocument } from '../../src/services/project-io';
import type { PathItem, VectorDocument } from '../../src/engines/vector-engine/types';
import type { Polygon } from '../../src/types/geometry';

const box = (x: number, y: number, w: number, h: number) => pathItem('rect', 'Rect', rectangle(x, y, w, h));
const square = (x: number, y: number, s: number): Polygon => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];
const page = (items: PathItem[]): VectorDocument => addItems(emptyDocument({ w: 1000, h: 600 }), items);
const items = (doc: VectorDocument) => doc.layers.flatMap(l => l.items);
const totalArea = (polys: Polygon[]) => polys.reduce((s, p) => s + polyArea(p), 0);

describe('unionPolygons', () => {
  it('merges overlapping squares into one outline with the right area', () => {
    const out = unionPolygons([square(0, 0, 10), square(5, 5, 10)]);
    expect(out).toHaveLength(1);
    expect(Math.abs(totalArea(out))).toBeCloseTo(175, 3);
  });

  it('keeps a counter as a hole under non-zero when it runs the other way round', () => {
    const hole = square(3, 3, 4).reverse();
    const out = unionPolygons([square(0, 0, 10), hole], 'nonzero');
    expect(Math.abs(totalArea(out))).toBeCloseTo(84, 3);
    expect(buildParts(out).parts[0].holes).toHaveLength(1);
  });

  it('removes an exact duplicate outline', () => {
    const out = unionPolygons([square(0, 0, 10), square(0, 0, 10)]);
    expect(out).toHaveLength(1);
    expect(Math.abs(totalArea(out))).toBeCloseTo(100, 3);
  });

  it('resolves a self-crossing bow tie into two clean triangles', () => {
    const out = unionPolygons([[[0, 0], [10, 10], [10, 0], [0, 10]]], 'nonzero');
    expect(out).toHaveLength(2);
    expect(buildParts(out).overlaps).toBe(0);
  });
});

describe('Join curves', () => {
  it('welds overlapping objects into one object of non-overlapping pieces, and undo-sized: one change', () => {
    const a = box(0, 0, 100, 50), b = box(80, 10, 60, 30), c = box(300, 0, 20, 20);
    const doc = page([a, b, c]);
    const r = joinItems(doc, [a.id, b.id, c.id], 'Joined');
    expect(r.id).not.toBeNull();
    expect(items(r.doc)).toHaveLength(1);
    const { closed } = toPolygons(items(r.doc));
    const built = buildParts(closed);
    expect(built.parts).toHaveLength(2);
    expect(built.overlaps).toBe(0);
    expect(built.parts.reduce((s, p) => s + p.area, 0)).toBeCloseTo(100 * 50 + 60 * 30 - 20 * 30 + 400, 1);
    // The original document is unchanged, so undo restores it exactly.
    expect(items(doc)).toHaveLength(3);
  });

  it('reads each object by its own fill rule: a hole drawn even-odd stays a hole', () => {
    const ring = pathItem('curves', 'Ring', [...rectangle(0, 0, 100, 100), ...rectangle(25, 25, 50, 50)]);
    const r = joinItems(page([ring]), [ring.id], 'Joined');
    expect(buildParts(toPolygons(items(r.doc)).closed).parts[0].holes).toHaveLength(1);
  });

  it('leaves open lines out and says how many', () => {
    const line = pathItem('line', 'Line', segment([0, 0], [50, 50])), a = box(0, 0, 10, 10);
    const r = joinItems(page([line, a]), [line.id, a.id], 'Joined');
    expect(r.open).toBe(1);
    expect(r.id).not.toBeNull();
  });

  it('does nothing when there is nothing closed to join', () => {
    const line = pathItem('line', 'Line', segment([0, 0], [50, 50]));
    const doc = page([line]);
    expect(joinItems(doc, [line.id], 'Joined').doc).toBe(doc);
  });
});

describe('unjoined text curves', () => {
  it('count overlapping glyph parts once when sent to production', () => {
    const glyphs: PathItem = { ...pathItem('text', 'ក', [...rectangle(0, 0, 50, 50), ...rectangle(40, 0, 50, 50)]), fillRule: 'nonzero' };
    const built = buildParts(toPolygons([glyphs]).closed);
    expect(built.parts).toHaveLength(1);
    expect(built.parts[0].area).toBeCloseTo(90 * 50, 1);
    expect(documentToSVG(page([glyphs]))).toContain('fill-rule="nonzero"');
  });
});

describe('Separate curves', () => {
  it('splits into pieces and keeps each counter with its letter', () => {
    const o = pathItem('curves', 'Two', [...rectangle(0, 0, 100, 100), ...rectangle(25, 25, 50, 50), ...ellipse(200, 0, 50, 50)]);
    const r = separateItems(page([o]), [o.id]);
    expect(r.ids).toHaveLength(2);
    const pieces = r.ids.map(id => findTop(r.doc, id)!.item as PathItem);
    const withHole = pieces.find(p => p.subpaths.length === 2);
    expect(withHole).toBeDefined();
    expect(pieces.find(p => p.subpaths.length === 1)).toBeDefined();
  });

  it('keeps an island inside a hole as a piece of its own', () => {
    const o = pathItem('curves', 'Nest', [...rectangle(0, 0, 100, 100), ...rectangle(10, 10, 80, 80), ...rectangle(30, 30, 40, 40)]);
    const r = separateItems(page([o]), [o.id]);
    expect(r.ids).toHaveLength(2);
  });
});

describe('Clean curves', () => {
  it('removes duplicate outlines, tiny pieces and repeated nodes, and reports them', () => {
    const dup = rectangle(0, 0, 50, 50)[0];
    const reversed = { closed: true, nodes: [...dup.nodes].reverse() };
    const speck = rectangle(200, 200, 0.3, 0.3)[0];
    const repeated = { closed: true, nodes: [{ p: [300, 0] as [number, number] }, { p: [300, 0] as [number, number] }, { p: [340, 0] as [number, number] }, { p: [340, 40] as [number, number] }] };
    const o = pathItem('curves', 'Messy', [dup, reversed, speck, repeated]);
    const r = cleanItems(page([o]), [o.id]);
    expect(r.report).toEqual({ duplicates: 1, tiny: 1, points: 1 });
    const cleaned = items(r.doc)[0] as PathItem;
    expect(cleaned.subpaths).toHaveLength(2);
    expect(cleaned.subpaths[1].nodes).toHaveLength(3);
  });

  it('returns the same object when it is already clean', () => {
    const a = box(0, 0, 10, 10), doc = page([a]);
    const r = cleanItems(doc, [a.id]);
    expect(items(r.doc)[0]).toBe(a);
    expect(r.report).toEqual({ duplicates: 0, tiny: 0, points: 0 });
  });
});

describe('Arrange', () => {
  it('lays objects in rows across the page with the gap between them', () => {
    const list = [box(500, 500, 400, 100), box(0, 0, 400, 200), box(100, 300, 400, 50), box(0, 0, 100, 100)];
    const doc = arrangeItems(page(list), list.map(i => i.id), 10);
    const b = list.map(i => itemBBox(findTop(doc, i.id)!.item)!);
    expect([b[0].x0, b[0].y0]).toEqual([10, 10]);
    expect(b[1].x0).toBeCloseTo(420, 6);
    // The third does not fit beside them (830 + 400 > 1000 − 10), so it starts the next row under the tallest.
    expect(b[2].x0).toBeCloseTo(10, 6);
    expect(b[2].y0).toBeCloseTo(10 + 200 + 10, 6);
    expect(b[3].x0).toBeCloseTo(420, 6);
  });
});

describe('saved documents with the new fields', () => {
  it('read back with fill rule and text source, and older ones without them', () => {
    const t: PathItem = {
      ...pathItem('text', 'សួស្តី', rectangle(0, 0, 10, 10)), fillRule: 'nonzero',
      text: { text: 'សួស្តី', font: 'rieb-cnc-khmer', refGlyph: 'ក', refHeight: 120, align: 'center', lineGap: 20, tracking: 0, joined: false }
    };
    const doc = JSON.parse(JSON.stringify(page([t, box(0, 0, 5, 5)])));
    const back = readDocument(doc);
    const [a, b] = items(back) as PathItem[];
    expect(a.fillRule).toBe('nonzero');
    expect(a.text?.text).toBe('សួស្តី');
    expect(a.kind).toBe('text');
    expect(b.fillRule).toBeUndefined();
    expect('text' in b).toBe(false);
    doc.layers[0].items[0].fillRule = 'weird';
    expect(() => readDocument(doc)).toThrow();
  });
});
