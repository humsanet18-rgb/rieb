import { describe, expect, it } from 'vitest';
import { checkDocument, closeOpenPaths, issueCount } from '../../src/engines/vector-engine/checks';
import { addItems, cleanItems, emptyDocument, joinItems, pathItem } from '../../src/engines/vector-engine/document';
import { polyline, rectangle } from '../../src/engines/vector-engine/shapes';
import type { PathItem, VectorDocument } from '../../src/engines/vector-engine/types';

const item = (id: string, subpaths: PathItem['subpaths']) => ({ ...pathItem('rect', id, subpaths), id });
const page = (items: PathItem[]): VectorDocument => addItems(emptyDocument({ w: 1000, h: 600 }), items);

describe('checkDocument', () => {
  it('finds nothing on clean, separate letters, and a dot in an O counter is not an overlap', () => {
    const O = item('O', [...rectangle(0, 0, 100, 100), ...rectangle(30, 30, 40, 40)]);
    const dot = item('dot', rectangle(45, 45, 10, 10));
    const r = checkDocument(page([O, dot, item('far', rectangle(300, 0, 50, 50))]));
    expect(r.items).toBe(3);
    expect(issueCount(r)).toBe(0);
  });

  it('reports open lines, and Close fixes those with three or more nodes', () => {
    const doc = page([item('v', polyline([[0, 0], [50, 100], [100, 0]], false)), item('l', polyline([[200, 0], [300, 0]], false))]);
    expect(checkDocument(doc).open).toEqual(['v', 'l']);
    expect(checkDocument(closeOpenPaths(doc, ['v', 'l'])).open).toEqual(['l']);
  });

  it('reports tiny pieces and repeated outlines, which Clean removes', () => {
    const doc = page([item('a', [...rectangle(0, 0, 100, 100), ...rectangle(0, 0, 100, 100), ...rectangle(200, 0, 0.2, 0.2)])]);
    const r = checkDocument(doc);
    expect(r.tiny).toEqual(['a']);
    expect(r.duplicate).toEqual(['a']);
    expect(issueCount(checkDocument(cleanItems(doc, ['a']).doc))).toBe(0);
  });

  it('groups overlapping and crossing objects, which Join welds into one piece', () => {
    const doc = page([item('a', rectangle(0, 0, 100, 100)), item('b', rectangle(90, 10, 100, 20)), item('c', rectangle(180, 0, 50, 50)),
      item('cross', rectangle(500, 40, 200, 20)), item('bar', rectangle(590, 0, 20, 100)), item('alone', rectangle(800, 0, 50, 50))]);
    const r = checkDocument(doc);
    expect(r.overlap.map(g => [...g].sort())).toEqual([['a', 'b', 'c'], ['bar', 'cross']]);
    const joined = joinItems(doc, r.overlap[0], 'joined').doc;
    expect(checkDocument(joined).overlap).toHaveLength(1);
  });
});
