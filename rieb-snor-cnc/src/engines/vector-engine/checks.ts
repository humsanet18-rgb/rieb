import type { BBox, Point, Polygon } from '../../types/geometry';
import type { VectorDocument, VItem } from './types';
import { cleanItems, flatOf, itemBBox, updateItems, walk } from './document';
import { segCross } from '../geometry-engine/geometry';

/**
 * What would go wrong if the page were cut as it is, per top-level object on a visible layer (the objects Send to
 * production takes). Each kind has a fix the operator chooses: Close, Clean or Join.
 */
export interface CheckReport {
  /** Objects checked. */
  items: number;
  /** Objects with an open line: it cannot be cut as a piece and is left out. */
  open: string[];
  /** Objects holding pieces smaller than the clean-up limit, or an outline drawn twice. */
  tiny: string[];
  duplicate: string[];
  /** Groups of separate objects whose outlines overlap or cross: cut apart, they would cut into each other. */
  overlap: string[][];
}

const overlapsBox = (a: BBox, b: BBox) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/** Even-odd: inside an object's ink, so a dot in the counter of an O is not inside the O. */
function insideInk(p: Point, polys: Polygon[]): boolean {
  let inside = false;
  for (const poly of polys) {
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

/** Edges crossing, checked edge by edge up to a budget; beyond it, vertices inside the other's ink decide. */
function inkOverlaps(A: Polygon[], B: Polygon[]): boolean {
  if (A.some(p => p.some(q => insideInk(q, B))) || B.some(p => p.some(q => insideInk(q, A)))) return true;
  const edgesA = A.reduce((n, p) => n + p.length, 0), edgesB = B.reduce((n, p) => n + p.length, 0);
  if (edgesA * edgesB > 4e6) return false;
  for (const a of A) for (let i = 0; i < a.length; i++) {
    const a0 = a[i], a1 = a[(i + 1) % a.length];
    for (const b of B) for (let j = 0; j < b.length; j++) if (segCross(a0, a1, b[j], b[(j + 1) % b.length])) return true;
  }
  return false;
}

function closedPolys(item: VItem): { closed: Polygon[]; open: boolean } {
  const closed: Polygon[] = [];
  let open = false;
  for (const { item: it } of walk([item])) {
    if (it.type !== 'path' || it.hidden) continue;
    const flats = flatOf(it);
    it.subpaths.forEach((s, k) => { if (s.closed && flats[k].length >= 3) closed.push(flats[k]); else open = true; });
  }
  return { closed, open };
}

export function checkDocument(doc: VectorDocument): CheckReport {
  const items = doc.layers.filter(l => l.visible).flatMap(l => l.items.filter(i => !i.hidden));
  const report: CheckReport = { items: items.length, open: [], tiny: [], duplicate: [], overlap: [] };
  const ink: { id: string; box: BBox; polys: Polygon[] }[] = [];
  for (const item of items) {
    const { closed, open } = closedPolys(item);
    if (open) report.open.push(item.id);
    // The same test Clean curves uses, so its fix clears what is reported.
    const clean = cleanItems(doc, [item.id]).report;
    if (clean.tiny) report.tiny.push(item.id);
    if (clean.duplicates) report.duplicate.push(item.id);
    const box = itemBBox(item);
    if (box && closed.length) ink.push({ id: item.id, box, polys: closed });
  }
  // Overlapping objects, gathered into groups that touch one another.
  const parent = ink.map((_, k) => k);
  const root = (k: number): number => (parent[k] === k ? k : (parent[k] = root(parent[k])));
  for (let i = 0; i < ink.length; i++) {
    for (let j = i + 1; j < ink.length; j++) {
      if (root(i) === root(j) || !overlapsBox(ink[i].box, ink[j].box)) continue;
      if (inkOverlaps(ink[i].polys, ink[j].polys)) parent[root(j)] = root(i);
    }
  }
  const groups = new Map<number, string[]>();
  ink.forEach((x, k) => { const r = root(k); groups.set(r, [...(groups.get(r) ?? []), x.id]); });
  report.overlap = [...groups.values()].filter(g => g.length > 1);
  return report;
}

/** Closes each open line of three or more nodes with a straight edge back to its start; two-node lines stay open. */
export function closeOpenPaths(doc: VectorDocument, ids: string[]): VectorDocument {
  const close = (i: VItem): VItem => (i.type === 'group' ? { ...i, children: i.children.map(close) }
    : i.subpaths.some(s => !s.closed && s.nodes.length >= 3) ? { ...i, subpaths: i.subpaths.map(s => (!s.closed && s.nodes.length >= 3 ? { ...s, closed: true } : s)) } : i);
  return updateItems(doc, ids, close);
}

export const issueCount = (r: CheckReport) => r.open.length + r.tiny.length + r.duplicate.length + r.overlap.length;
