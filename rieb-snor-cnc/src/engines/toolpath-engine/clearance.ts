import type { BBox, PlacedItem, Point, Rect } from '../../types/geometry';
import { bboxOf, pointSegDistance, segCross, segHitsRect } from '../geometry-engine/geometry';

/**
 * The hot wire never leaves the foam, so every straight move between two cuts is itself a cut. This decides whether such
 * a move runs through a piece, or passes so close that the wire's heat would melt a mark into it. It is the one rule
 * shared by the path planner, which must avoid both, and the export check, which refuses the first and warns of the second.
 */

/**
 * How far a move must stay from every piece except where it starts and ends. The wire melts foam on both sides of
 * itself, so passing closer marks the letter. A third of the gap between pieces, so a move can still pass between two
 * of them, within 0.5 to 1.5 mm.
 */
export const clearanceFor = (gap: number): number => Math.min(1.5, Math.max(0.5, (Number.isFinite(gap) ? gap : 5) * 0.3));

/**
 * Every outline segment on the sheet, filed in square cells so that a question about one move or one point looks only
 * at the segments around it, not at every letter on the sheet.
 */
interface Grid {
  size: number; x0: number; y0: number; cols: number; rows: number;
  /** Segment k runs from (seg[4k], seg[4k+1]) to (seg[4k+2], seg[4k+3]), on piece piece[k], of a hole or not. */
  seg: Float64Array; piece: Int32Array; hole: Uint8Array;
  /** The segments in cell c are list[start[c]] to list[start[c + 1] - 1]. */
  start: Int32Array; list: Int32Array;
  /** Marks a segment already seen in the current question. */
  seen: Int32Array; stamp: number;
}

/**
 * The pieces on one sheet (all of them, not only the ones being linked), the no-go zones, and the distance the planner
 * keeps from pieces (0: only never cut through them), ready for many questions.
 */
export interface Field { items: PlacedItem[]; boxes: BBox[]; zones: Rect[]; clear: number; grid: Grid }

/** Cell size in mm: a few outline points each at the sizes letters are cut. */
const CELL = 4;

function gridOf(items: PlacedItem[], boxes: BBox[]): Grid {
  let n = 0;
  for (const it of items) for (const c of [...it.outers, ...it.holes]) n += c.length;
  const seg = new Float64Array(n * 4), piece = new Int32Array(n), hole = new Uint8Array(n);
  let k = 0;
  items.forEach((it, i) => {
    for (const [list, isHole] of [[it.outers, 0], [it.holes, 1]] as const) for (const c of list) {
      for (let m = 0; m < c.length; m++) {
        const p = c[m], q = c[(m + 1) % c.length];
        seg[k * 4] = p[0]; seg[k * 4 + 1] = p[1]; seg[k * 4 + 2] = q[0]; seg[k * 4 + 3] = q[1];
        piece[k] = i; hole[k] = isHole; k++;
      }
    }
  });
  const x0 = Math.min(0, ...boxes.map(b => b.x0)) - CELL, y0 = Math.min(0, ...boxes.map(b => b.y0)) - CELL;
  const cols = Math.ceil((Math.max(0, ...boxes.map(b => b.x1)) - x0) / CELL) + 2;
  const rows = Math.ceil((Math.max(0, ...boxes.map(b => b.y1)) - y0) / CELL) + 2;
  const cellsOf = (k: number, each: (c: number) => void) => {
    const c0 = Math.floor((Math.min(seg[k * 4], seg[k * 4 + 2]) - x0) / CELL), c1 = Math.floor((Math.max(seg[k * 4], seg[k * 4 + 2]) - x0) / CELL);
    const r0 = Math.floor((Math.min(seg[k * 4 + 1], seg[k * 4 + 3]) - y0) / CELL), r1 = Math.floor((Math.max(seg[k * 4 + 1], seg[k * 4 + 3]) - y0) / CELL);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) each(r * cols + c);
  };
  const start = new Int32Array(cols * rows + 1);
  for (let k = 0; k < n; k++) cellsOf(k, c => { start[c + 1]++; });
  for (let c = 0; c < cols * rows; c++) start[c + 1] += start[c];
  const fill = start.slice(0, cols * rows), list = new Int32Array(start[cols * rows]);
  for (let k = 0; k < n; k++) cellsOf(k, c => { list[fill[c]++] = k; });
  return { size: CELL, x0, y0, cols, rows, seg, piece, hole, start, list, seen: new Int32Array(n), stamp: 0 };
}

export function fieldOf(items: PlacedItem[], zones: Rect[] = [], clear = 0): Field {
  const boxes = items.map(it => bboxOf(it.outers.flat()));
  return { items, zones, clear, boxes, grid: gridOf(items, boxes) };
}

/** How far a point may be from an outline and still count as on it: paths are stored to 0.01 mm. */
const ON = 0.05;
/** The ends of a move touch the outlines it joins; only what happens beyond this distance from them counts. */
const END = 0.2;

const colOf = (g: Grid, x: number) => Math.floor((x - g.x0) / g.size);
const rowOf = (g: Grid, y: number) => Math.floor((y - g.y0) / g.size);
const ends = (g: Grid, k: number): [Point, Point] => [[g.seg[k * 4], g.seg[k * 4 + 1]], [g.seg[k * 4 + 2], g.seg[k * 4 + 3]]];

/** Calls `each` with every segment filed in the cells from column c0 to c1 and row r0 to r1 (clipped to the grid). */
function scan(g: Grid, c0: number, c1: number, r0: number, r1: number, each: (k: number) => void): void {
  c0 = Math.max(0, c0); c1 = Math.min(g.cols - 1, c1); r0 = Math.max(0, r0); r1 = Math.min(g.rows - 1, r1);
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
    const cell = r * g.cols + c;
    for (let m = g.start[cell]; m < g.start[cell + 1]; m++) each(g.list[m]);
  }
}

function onPiece(p: Point, f: Field, i: number, only?: 'hole' | 'outer'): boolean {
  const g = f.grid;
  let on = false;
  scan(g, colOf(g, p[0] - ON), colOf(g, p[0] + ON), rowOf(g, p[1] - ON), rowOf(g, p[1] + ON), k => {
    if (on || g.piece[k] !== i || (only === 'hole' && !g.hole[k]) || (only === 'outer' && g.hole[k])) return;
    const [s, e] = ends(g, k);
    if (pointSegDistance(p, s, e) < ON) on = true;
  });
  return on;
}

/** The first of `among` whose outline the point lies on, or -1. */
export function pieceAt(p: Point, f: Field, among: number[]): number {
  return among.find(i => onPiece(p, f, i)) ?? -1;
}

/** Whether the point is inside the piece's outlines: even-odd, so inside an outer and not in a hole of it. */
function inside(p: Point, f: Field, i: number, outersOnly = false): boolean {
  const g = f.grid, x = p[0], y = p[1], row = rowOf(g, y);
  if (row < 0 || row >= g.rows || x > f.boxes[i].x1) return false;
  const stamp = ++g.stamp;
  let odd = false;
  // A ray to the right crosses the outline once for every segment that spans its height there, all filed in its row.
  scan(g, colOf(g, x), colOf(g, f.boxes[i].x1), row, row, k => {
    if (g.piece[k] !== i || g.seen[k] === stamp || (outersOnly && g.hole[k])) return;
    g.seen[k] = stamp;
    const xi = g.seg[k * 4], yi = g.seg[k * 4 + 1], xj = g.seg[k * 4 + 2], yj = g.seg[k * 4 + 3];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) odd = !odd;
  });
  return odd;
}

/** Where a slot into the piece may end: on the edge of one of its holes, or inside its outline (an island in a hole). */
const slotEnd = (p: Point, f: Field, i: number) =>
  onPiece(p, f, i, 'hole') || (inside(p, f, i, true) && !onPiece(p, f, i, 'outer'));

/** Grazing an outline is not cutting into the piece. */
const inMaterial = (p: Point, f: Field, i: number) => inside(p, f, i) && !onPiece(p, f, i);

/** The segments of each piece that come within r of the move from a to b. */
function corridor(f: Field, a: Point, b: Point, r: number): Map<number, number[]> {
  const g = f.grid, { start, list, seen, piece } = g, out = new Map<number, number[]>(), stamp = ++g.stamp;
  const minx = Math.min(a[0], b[0]), maxx = Math.max(a[0], b[0]), dx = b[0] - a[0], dy = b[1] - a[1];
  // Segments of one cell mostly belong to one piece.
  let last = -1, into: number[] = [];
  for (let c = Math.max(0, colOf(g, minx - r)), c1 = Math.min(g.cols - 1, colOf(g, maxx + r)); c <= c1; c++) {
    // The stretch of the move within reach of this column, and so the rows it passes.
    const X0 = Math.max(minx, g.x0 + c * g.size - r), X1 = Math.min(maxx, g.x0 + (c + 1) * g.size + r);
    let lo = Math.min(a[1], b[1]), hi = Math.max(a[1], b[1]);
    if (Math.abs(dx) > 1e-12) {
      const y0 = a[1] + dy * (X0 - a[0]) / dx, y1 = a[1] + dy * (X1 - a[0]) / dx;
      lo = Math.min(y0, y1); hi = Math.max(y0, y1);
    }
    for (let row = Math.max(0, rowOf(g, lo - r)), r1 = Math.min(g.rows - 1, rowOf(g, hi + r)); row <= r1; row++) {
      const cell = row * g.cols + c;
      for (let m = start[cell], e = start[cell + 1]; m < e; m++) {
        const k = list[m];
        if (seen[k] === stamp) continue;
        seen[k] = stamp;
        if (piece[k] !== last) {
          last = piece[k];
          into = out.get(last) ?? [];
          if (!into.length) out.set(last, into);
        }
        into.push(k);
      }
    }
  }
  return out;
}

function cutsInto(a: Point, b: Point, f: Field, i: number, segs: number[]): boolean {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]), s = Math.min(END, len / 4);
  const ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len;
  const a2: Point = [a[0] + ux * s, a[1] + uy * s], b2: Point = [b[0] - ux * s, b[1] - uy * s];
  const dx = b2[0] - a2[0], dy = b2[1] - a2[1];
  // Where the move crosses the piece's outlines, as fractions along it.
  const cross: number[] = [];
  for (const k of segs) {
    const [p, q] = ends(f.grid, k);
    if (!segCross(a2, b2, p, q)) continue;
    const ex = q[0] - p[0], ey = q[1] - p[1], den = dx * ey - dy * ex;
    if (den) cross.push(((p[0] - a2[0]) * ey - (p[1] - a2[1]) * ex) / den);
  }
  // Between two crossings the move is either in the material or out of it. A corner it only grazes (a few thousandths
  // of a millimetre) is not a cut, so each stretch is judged by points well inside it, three of them, since one can
  // happen to pass close to a hole. Without any crossing, a move whose two ends both sit on the piece can still run
  // through it (a chord).
  const cuts = [0, ...cross.sort((x, y) => x - y), 1];
  for (let k = 1; k < cuts.length; k++) {
    const t0 = cuts[k - 1], w = cuts[k] - t0;
    for (const u of [0.25, 0.5, 0.75]) {
      const t = t0 + w * u;
      if (inMaterial([a2[0] + dx * t, a2[1] + dy * t], f, i)) return true;
    }
  }
  return false;
}

function segDistance(a: Point, b: Point, p: Point, q: Point): number {
  if (segCross(a, b, p, q)) return 0;
  return Math.min(pointSegDistance(a, p, q), pointSegDistance(b, p, q), pointSegDistance(p, a, b), pointSegDistance(q, a, b));
}

/**
 * Whether the move comes within `clear` of the piece's outline anywhere but where it starts or ends on it. Near such an
 * end only a short stretch (twice the distance) is excused, so a move must leave the outline at a fair angle: one that
 * runs off along the letter would melt a groove into it.
 */
function tooClose(a: Point, b: Point, f: Field, i: number, clear: number, segs: number[]): boolean {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len;
  const ea = onPiece(a, f, i) ? clear * 2 : 0, eb = onPiece(b, f, i) ? clear * 2 : 0;
  if (ea + eb >= len) return false;
  const a2: Point = [a[0] + ux * ea, a[1] + uy * ea], b2: Point = [b[0] - ux * eb, b[1] - uy * eb];
  return segs.some(k => { const [p, q] = ends(f.grid, k); return segDistance(a2, b2, p, q) < clear; });
}

export interface BlockOptions {
  /** Count no-go zones (the export check reports those on its own). */
  zones?: boolean;
  /** Also count passing closer than this to a piece, in mm. */
  clear?: number;
}

const within = (p: Point, b: BBox) => p[0] >= b.x0 && p[0] <= b.x1 && p[1] >= b.y0 && p[1] <= b.y1;

/**
 * The piece a straight move from a to b cuts into (or, with `clear`, passes too close to), -2 when it crosses a no-go
 * zone, or -1 when it is clear. The one cut through material that cannot be avoided is not counted: a slot from a
 * piece's edge into its own outline, to reach one of its holes or an island inside one.
 */
export function blockedBy(a: Point, b: Point, f: Field, { zones = true, clear = 0 }: BlockOptions = {}): number {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (!(len > 1e-9)) return -1;
  if (zones && f.zones.some(z => segHitsRect(a, b, z))) return -2;
  const slot = (i: number) => (onPiece(a, f, i) && slotEnd(b, f, i)) || (onPiece(b, f, i) && slotEnd(a, f, i));
  // Most moves that cut a piece leave an outline inwards, into the letter they start from: a point just past each end
  // tells at once, before the whole length is looked at.
  if (len > 4 * END) {
    for (const [p, q] of [[a, b], [b, a]]) {
      const s = (END + ON) / len, x: Point = [p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s];
      for (let i = 0; i < f.boxes.length; i++) if (within(x, f.boxes[i]) && inMaterial(x, f, i) && !slot(i)) return i;
    }
  }
  const near = corridor(f, a, b, Math.max(clear, ON));
  // A move can also lie wholly inside a piece without coming near its outline: one that starts inside it.
  f.boxes.forEach((box, i) => { if (!near.has(i) && (within(a, box) || within(b, box))) near.set(i, []); });
  for (const i of [...near.keys()].sort((x, y) => x - y)) {
    const segs = near.get(i)!;
    // Passing too close is the quicker question, and every cut into the piece but a chord through it also passes too close.
    if (!(clear > 0 && tooClose(a, b, f, i, clear, segs)) && !cutsInto(a, b, f, i, segs)) continue;
    if (!slot(i)) return i;
  }
  return -1;
}

/** The indexes of the k cheapest of n candidates, cheapest first, without sorting all n. */
export function cheapest(n: number, cost: (i: number) => number, k: number): number[] {
  const size = Math.min(k, n), c = new Float64Array(size), idx = new Int32Array(size);
  let used = 0;
  const down = (at: number) => {
    for (;;) {
      const l = at * 2 + 1, r = l + 1;
      let top = at;
      if (l < used && c[l] > c[top]) top = l;
      if (r < used && c[r] > c[top]) top = r;
      if (top === at) return;
      [c[at], c[top]] = [c[top], c[at]];
      [idx[at], idx[top]] = [idx[top], idx[at]];
      at = top;
    }
  };
  for (let i = 0; i < n; i++) {
    const v = cost(i);
    if (!(v < Infinity)) continue;
    if (used < size) {
      // Grow the max-heap by one.
      let at = used++;
      c[at] = v; idx[at] = i;
      while (at > 0) {
        const up = (at - 1) >> 1;
        if (c[up] >= c[at]) break;
        [c[at], c[up]] = [c[up], c[at]];
        [idx[at], idx[up]] = [idx[up], idx[at]];
        at = up;
      }
    } else if (v < c[0]) { c[0] = v; idx[0] = i; down(0); }
  }
  return [...idx.subarray(0, used)].map((i, k) => [c[k], i] as const).sort((p, q) => p[0] - q[0]).map(x => x[1]);
}

/** Finds the k points nearest to any point, by looking in rings of cells around it, nearest ring first. */
function nearestOf(pts: Point[]): (p: Point, k: number) => number[] {
  if (!pts.length) return () => [];
  const box = bboxOf(pts);
  const size = Math.max(0.5, Math.sqrt(Math.max(1, (box.x1 - box.x0) * (box.y1 - box.y0)) / pts.length) * 2);
  const cols = Math.floor((box.x1 - box.x0) / size) + 1, rows = Math.floor((box.y1 - box.y0) / size) + 1;
  const cellOf = (q: Point) => Math.floor((q[1] - box.y0) / size) * cols + Math.floor((q[0] - box.x0) / size);
  const start = new Int32Array(cols * rows + 1);
  for (const q of pts) start[cellOf(q) + 1]++;
  for (let c = 0; c < cols * rows; c++) start[c + 1] += start[c];
  const fill = start.slice(0, cols * rows), list = new Int32Array(pts.length);
  pts.forEach((q, j) => { list[fill[cellOf(q)]++] = j; });
  return (p, k) => {
    const cx = Math.min(cols - 1, Math.max(0, Math.floor((p[0] - box.x0) / size)));
    const cy = Math.min(rows - 1, Math.max(0, Math.floor((p[1] - box.y0) / size)));
    // The best k so far, nearest first (k is small).
    const d: number[] = [], idx: number[] = [];
    const take = (j: number) => {
      const dist = Math.hypot(p[0] - pts[j][0], p[1] - pts[j][1]);
      if (d.length === k && dist >= d[k - 1]) return;
      let at = d.length === k ? k - 1 : d.length;
      while (at > 0 && d[at - 1] > dist) { if (at < k) { d[at] = d[at - 1]; idx[at] = idx[at - 1]; } at--; }
      d[at] = dist; idx[at] = j;
    };
    const cell = (c: number, r: number) => { const n = r * cols + c; for (let m = start[n]; m < start[n + 1]; m++) take(list[m]); };
    for (let ring = 0; ring <= Math.max(cols, rows); ring++) {
      // Every point in this ring of cells is at least this far away.
      if (d.length === k && (ring - 1) * size > d[k - 1]) break;
      for (let c = Math.max(0, cx - ring), c1 = Math.min(cols - 1, cx + ring); c <= c1; c++) {
        if (cy - ring >= 0) cell(c, cy - ring);
        if (ring && cy + ring < rows) cell(c, cy + ring);
      }
      for (let r = Math.max(0, cy - ring + 1), r1 = Math.min(rows - 1, cy + ring - 1); r <= r1; r++) {
        if (cx - ring >= 0) cell(cx - ring, r);
        if (cx + ring < cols) cell(cx + ring, r);
      }
    }
    return idx.slice(0, d.length);
  };
}

/**
 * The cheapest clear straight move from one of `from` to one of `to`, where leaving from `from[i]` costs `base(i)` on
 * top of the move's length. Each start brings only its few nearest ends, so many cheap but blocked moves from one spot
 * (beside a long word, all of them through it) cannot crowd out the clear one around its end. Null when none is clear,
 * or none of the `limit` cheapest is.
 */
export function clearMove(from: Point[], base: (i: number) => number, to: Point[], clear: (p: Point, q: Point) => boolean, perStart = 6, limit = Infinity): { i: number; j: number } | null {
  if (!from.length || !to.length) return null;
  const nearest = nearestOf(to), aim = bboxOf(to);
  // Best first: a start is worth looking at only while what it costs to get there plus the distance to the ends' box
  // (the least any of its moves can cost) is below the cheapest move already waiting to be tried. The moves come out
  // cheapest first, exactly as if every start's moves had been listed and sorted.
  const cost: number[] = [], start: number[] = [], end: number[] = [];
  const heap: number[] = [];
  const less = (x: number, y: number) => cost[x] < cost[y];
  const push = (c: number, i: number, j: number) => {
    const n = cost.length;
    cost.push(c); start.push(i); end.push(j);
    let k = heap.length;
    heap.push(n);
    while (k > 0) {
      const up = (k - 1) >> 1;
      if (!less(heap[k], heap[up])) break;
      [heap[k], heap[up]] = [heap[up], heap[k]];
      k = up;
    }
  };
  const pop = (): number => {
    const top = heap[0], last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let k = 0;
      for (;;) {
        const l = k * 2 + 1, r = l + 1;
        let m = k;
        if (l < heap.length && less(heap[l], heap[m])) m = l;
        if (r < heap.length && less(heap[r], heap[m])) m = r;
        if (m === k) break;
        [heap[k], heap[m]] = [heap[m], heap[k]];
        k = m;
      }
    }
    return top;
  };
  // A start not yet looked at is an entry with end -1, at its least possible cost.
  for (let i = 0; i < from.length; i++) {
    const p = from[i], gap = Math.hypot(Math.max(aim.x0 - p[0], 0, p[0] - aim.x1), Math.max(aim.y0 - p[1], 0, p[1] - aim.y1));
    push(base(i) + gap, i, -1);
  }
  let tried = 0;
  while (heap.length && tried < limit) {
    const n = pop(), i = start[n], j = end[n];
    if (j < 0) {
      const p = from[i], b = base(i);
      for (const k of nearest(p, perStart)) push(b + Math.hypot(p[0] - to[k][0], p[1] - to[k][1]), i, k);
    } else if (tried++, clear(from[i], to[j])) return { i, j };
  }
  return null;
}
