import { bboxOf, pointInPoly } from '../../src/engines/geometry-engine/geometry';
import type { BBox, PlacedItem, Point, Polygon } from '../../src/types/geometry';

function segDist(p: Point, a: Point, b: Point): number {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
const contourDist = (p: Point, c: Polygon) => { let d = Infinity; for (let k = 0; k < c.length; k++) d = Math.min(d, segDist(p, c[k], c[(k + 1) % c.length])); return d; };
const within = (p: Point, b: BBox, pad = 0) => p[0] >= b.x0 - pad && p[0] <= b.x1 + pad && p[1] >= b.y0 - pad && p[1] <= b.y1 + pad;

export interface Crossing { from: Point; to: Point; piece: number; at: Point }

/**
 * Every wire move that runs through a piece's material, found independently of the planner: points along each move are
 * tested against every piece. The one cut through material that cannot be avoided is the slot from a letter's outside
 * into one of its own holes (or an island in it), so a move that starts on a piece and ends inside that piece is allowed.
 */
export function crossings(items: PlacedItem[], path: Polygon): Crossing[] {
  const boxes = items.map(it => bboxOf(it.outers.flat()));
  const contours = items.map(it => [...it.outers, ...it.holes]);
  const onPiece = (p: Point, i: number) => within(p, boxes[i], 0.1) && contours[i].some(c => contourDist(p, c) < 0.05);
  const inMaterial = (p: Point, i: number) => within(p, boxes[i]) && items[i].outers.some(o => pointInPoly(p, o)) && !items[i].holes.some(h => pointInPoly(p, h));
  const insideOuter = (p: Point, i: number) => items[i].outers.some(o => pointInPoly(p, o)) || onPiece(p, i);
  const out: Crossing[] = [];
  for (let s = 1; s < path.length; s++) {
    const a = path[s - 1], b = path[s], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 0.2) continue;
    const n = Math.max(3, Math.ceil(len / 0.5));
    for (let i = 0; i < items.length; i++) {
      const span = { x0: Math.min(a[0], b[0]), y0: Math.min(a[1], b[1]), x1: Math.max(a[0], b[0]), y1: Math.max(a[1], b[1]) };
      if (span.x1 < boxes[i].x0 || span.x0 > boxes[i].x1 || span.y1 < boxes[i].y0 || span.y0 > boxes[i].y1) continue;
      let hit: Point | undefined;
      for (let k = 1; k < n && !hit; k++) {
        const m: Point = [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n];
        if (inMaterial(m, i) && contours[i].every(c => contourDist(m, c) > 0.3)) hit = m;
      }
      if (!hit) continue;
      // The slot into the letter's own hole: from its edge to a point inside its outline.
      const slot = (onPiece(a, i) && insideOuter(b, i)) || (onPiece(b, i) && insideOuter(a, i));
      if (!slot) out.push({ from: a, to: b, piece: i, at: hit });
    }
  }
  return out;
}

export interface ClosePass { from: Point; to: Point; piece: number; at: Point; distance: number }

/**
 * Moves between cuts that pass closer than `clear` (or `report`) to a piece, measured independently of the planner by points every
 * 0.25 mm. Where a move starts or ends on a piece, the first 2 × clear of it are excused for that piece (the move has to
 * leave the outline somewhere); the slot into a piece's own hole is excused entirely.
 */
export function closePasses(items: PlacedItem[], bridges: [Point, Point][], clear: number, report = clear): ClosePass[] {
  const boxes = items.map(it => bboxOf(it.outers.flat()));
  const contours = items.map(it => [...it.outers, ...it.holes]);
  const dist = (p: Point, i: number) => Math.min(...contours[i].map(c => contourDist(p, c)));
  const onPiece = (p: Point, i: number) => within(p, boxes[i], 0.1) && dist(p, i) < 0.05;
  const insideOuter = (p: Point, i: number) => items[i].outers.some(o => pointInPoly(p, o)) && !items[i].outers.some(o => contourDist(p, o) < 0.05);
  const onHole = (p: Point, i: number) => items[i].holes.some(h => contourDist(p, h) < 0.05);
  const out: ClosePass[] = [];
  for (const [a, b] of bridges) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 0.2) continue;
    for (let i = 0; i < items.length; i++) {
      if (!within(a, boxes[i], len + clear) && !within(b, boxes[i], len + clear)) continue;
      const aOn = onPiece(a, i), bOn = onPiece(b, i);
      if ((aOn && (onHole(b, i) || insideOuter(b, i))) || (bOn && (onHole(a, i) || insideOuter(a, i)))) continue;
      const n = Math.ceil(len / 0.25);
      let worst: { at: Point; d: number } | undefined;
      for (let k = 0; k <= n; k++) {
        const s = len * k / n;
        if ((aOn && s < clear * 2) || (bOn && len - s < clear * 2)) continue;
        const m: Point = [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n];
        if (!within(m, boxes[i], clear)) continue;
        const d = dist(m, i);
        if (d < report * 0.98 && (!worst || d < worst.d)) worst = { at: m, d };
      }
      if (worst) out.push({ from: a, to: b, piece: i, at: worst.at, distance: worst.d });
    }
  }
  return out;
}
