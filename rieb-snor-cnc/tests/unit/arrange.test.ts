import { describe, expect, it } from 'vitest';
import { ARRANGE_DEFAULTS, arrangeLetters } from '../../src/engines/vector-engine/arrange';
import { addItems, emptyDocument, itemBBox, pathItem } from '../../src/engines/vector-engine/document';
import { rectangle } from '../../src/engines/vector-engine/shapes';
import type { PathItem, VectorDocument } from '../../src/engines/vector-engine/types';

const box = (name: string, x: number, y: number, w: number, h: number) => ({ ...pathItem('rect', name, rectangle(x, y, w, h)), id: name });
const page = (items: PathItem[]): VectorDocument => addItems(emptyDocument({ w: 1000, h: 600 }), items);
const bb = (doc: VectorDocument, id: string) => itemBBox(doc.layers[0].items.find(i => i.id === id)!)!;

describe('arrangeLetters', () => {
  // Three "letters" scattered, read left to right as a, b, c.
  const doc = page([box('c', 500, 100, 60, 120), box('a', 50, 120, 40, 80), box('b', 300, 90, 80, 100)]);
  const ids = ['c', 'a', 'b'];

  it('keeps reading order, sets the gaps and starts where the objects were', () => {
    const r = arrangeLetters(doc, ids, { ...ARRANGE_DEFAULTS, colGap: 20, rowGap: 15, maxWidth: 1000, align: 'bottom' });
    const a = bb(r.doc, 'a'), b = bb(r.doc, 'b'), c = bb(r.doc, 'c');
    expect(a.x0).toBeCloseTo(50);
    expect(b.x0).toBeCloseTo(a.x1 + 20);
    expect(c.x0).toBeCloseTo(b.x1 + 20);
    // Aligned on the bottom of the tallest (c, 120 mm), from the top of the original block (y 90).
    for (const x of [a, b, c]) expect(x.y1).toBeCloseTo(90 + 120);
    expect(r.rows).toBe(1);
    expect(r.width).toBeCloseTo(40 + 80 + 60 + 40);
  });

  it('makes every object the same height, keeping its proportions', () => {
    const r = arrangeLetters(doc, ids, { ...ARRANGE_DEFAULTS, height: 100, colGap: 10 });
    for (const id of ids) { const x = bb(r.doc, id); expect(x.y1 - x.y0).toBeCloseTo(100); }
    const a = bb(r.doc, 'a');
    expect(a.x1 - a.x0).toBeCloseTo(50); // 40 × 100/80
  });

  it('starts a new row before the maximum width, with the row gap', () => {
    const r = arrangeLetters(doc, ids, { ...ARRANGE_DEFAULTS, colGap: 10, rowGap: 30, maxWidth: 140, align: 'top' });
    expect(r.rows).toBe(2);
    const a = bb(r.doc, 'a'), b = bb(r.doc, 'b'), c = bb(r.doc, 'c');
    expect(b.y0).toBeCloseTo(a.y0);
    expect(c.x0).toBeCloseTo(50);
    expect(c.y0).toBeCloseTo(90 + 100 + 30);
  });

  it('can keep the order the objects were made in', () => {
    const r = arrangeLetters(doc, ids, { ...ARRANGE_DEFAULTS, order: 'document', colGap: 0 });
    expect(bb(r.doc, 'c').x0).toBeCloseTo(50);
    expect(bb(r.doc, 'a').x0).toBeCloseTo(110);
  });

  it('leaves the document alone when nothing can be arranged', () => {
    expect(arrangeLetters(doc, [], ARRANGE_DEFAULTS).doc).toBe(doc);
  });
});

describe('projectThumb', () => {
  it('draws the page outlines small, on a fixed grid, and nothing for an empty project', async () => {
    const { projectThumb } = await import('../../src/services/thumbnail');
    const base = { id: 'p', name: 'p', createdAt: '', updatedAt: '', designs: [], settings: {} as never, profileId: '', layouts: [], activeLayoutId: null, baseName: 'p' };
    expect(projectThumb(base)).toBeUndefined();
    const t = projectThumb({ ...base, document: page([box('a', 100, 100, 200, 100)]) })!;
    expect(t.w).toBe(120);
    expect(t.h).toBe(60);
    expect(t.d).toMatch(/^M0 0L120 0L120 60L0 60Z$/);
  });
});
