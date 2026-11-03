import type { BBox } from '../../types/geometry';
import type { VectorDocument } from './types';
import { scaleAbout, selectionBBox, transformItem, translate, updateItems } from './document';
import { matMul } from '../geometry-engine/geometry';

export interface ArrangeOptions {
  /** Every object scaled to this height (mm), keeping its proportions; null keeps sizes. */
  height: number | null;
  /** Space between objects in a row, and between rows (mm). */
  colGap: number;
  rowGap: number;
  /** A row is closed before it grows wider than this (mm). */
  maxWidth: number;
  /** Where objects sit in a row that holds taller ones. */
  align: 'top' | 'middle' | 'bottom';
  /** `reading`: as they stand now, row by row and left to right. `document`: the order they were made in. */
  order: 'reading' | 'document';
}

export const ARRANGE_DEFAULTS: ArrangeOptions = { height: null, colGap: 10, rowGap: 10, maxWidth: 1000, align: 'bottom', order: 'reading' };

export interface ArrangeResult {
  doc: VectorDocument;
  rows: number;
  /** The arranged block, mm. */
  width: number;
  height: number;
}

/** Objects in reading order: bands of objects whose heights overlap, top to bottom, each band left to right. */
function readingOrder(boxes: { id: string; b: BBox }[]): { id: string; b: BBox }[] {
  const byTop = [...boxes].sort((p, q) => p.b.y0 - q.b.y0);
  const bands: { y1: number; items: { id: string; b: BBox }[] }[] = [];
  for (const x of byTop) {
    const band = bands[bands.length - 1];
    if (band && x.b.y0 < band.y1) { band.items.push(x); band.y1 = Math.max(band.y1, x.b.y1); }
    else bands.push({ y1: x.b.y1, items: [x] });
  }
  return bands.flatMap(b => b.items.sort((p, q) => (p.b.x0 + p.b.x1) - (q.b.x0 + q.b.x1)));
}

/**
 * Lays the objects out in rows from the top-left of where they are now: optionally the same height, a set gap
 * between them and between rows, rows no wider than `maxWidth`, aligned in each row. Groups move as one, so the
 * parts of a letter that are grouped stay together. Nothing else in the document changes.
 */
export function arrangeLetters(doc: VectorDocument, ids: string[], o: ArrangeOptions): ArrangeResult {
  const found = ids.map(id => ({ id, b: selectionBBox(doc, [id]) })).filter((x): x is { id: string; b: BBox } => !!x.b && x.b.y1 - x.b.y0 > 0);
  const all = selectionBBox(doc, found.map(x => x.id));
  if (!found.length || !all) return { doc, rows: 0, width: 0, height: 0 };
  const list = o.order === 'reading' ? readingOrder(found) : found;
  // Sizes after scaling.
  const sized = list.map(({ id, b }) => {
    const k = o.height ? o.height / (b.y1 - b.y0) : 1;
    return { id, b, k, w: (b.x1 - b.x0) * k, h: (b.y1 - b.y0) * k };
  });
  const rows: (typeof sized)[] = [];
  let width = 0;
  for (const s of sized) {
    const row = rows[rows.length - 1];
    const rowW = row ? row.reduce((n, x) => n + x.w, 0) + o.colGap * row.length : 0;
    if (row && rowW + s.w > o.maxWidth) rows.push([s]);
    else if (row) row.push(s);
    else rows.push([s]);
  }
  const moves = new Map<string, { k: number; b: BBox; x: number; y: number }>();
  let y = all.y0;
  for (const row of rows) {
    const rowH = Math.max(...row.map(s => s.h));
    let x = all.x0;
    for (const s of row) {
      const dy = o.align === 'top' ? 0 : o.align === 'middle' ? (rowH - s.h) / 2 : rowH - s.h;
      moves.set(s.id, { k: s.k, b: s.b, x, y: y + dy });
      x += s.w + o.colGap;
    }
    width = Math.max(width, x - o.colGap - all.x0);
    y += rowH + o.rowGap;
  }
  const out = updateItems(doc, [...moves.keys()], item => {
    const m = moves.get(item.id)!;
    // Scale about the object's top-left corner, then move that corner to its place.
    const scale = scaleAbout(m.k, m.k, m.b.x0, m.b.y0);
    return transformItem(item, matMul(translate(m.x - m.b.x0, m.y - m.b.y0), scale));
  });
  return { doc: out, rows: rows.length, width, height: y - o.rowGap - all.y0 };
}
