import type { BBox, PlacedItem, Point, Polygon, Rect, StartSpec, Stroke } from '../../types/geometry';
import { bboxOf, boxGap, densify, pointInPoly } from '../geometry-engine/geometry';
import { blockedBy, clearMove, fieldOf, type Field } from './clearance';

const DENSIFY = 2.5; // mm max spacing on contours used for bridge search
/** How much longer, in mm, a link that keeps its distance from the pieces may be and still be preferred. */
const CLOSE = 1000;

interface Node { pts: Polygon; part: number; hole: boolean; bbox: BBox }
/** `open`: the nearest link cuts into a piece and no clear one has been looked for yet, so `d` is only a lower bound. */
interface Link { a: number; b: number; d: number; ia: number; ib: number; open?: boolean }

function nearestPair(A: Node, B: Node) {
  let best = Infinity, ia = 0, ib = 0;
  const P = A.pts, Q = B.pts;
  for (let i = 0; i < P.length; i++) {
    const x = P[i][0], y = P[i][1];
    for (let j = 0; j < Q.length; j++) {
      const dx = x - Q[j][0], dy = y - Q[j][1], d = dx * dx + dy * dy;
      if (d < best) { best = d; ia = i; ib = j; }
    }
  }
  return { d: Math.sqrt(best), ia, ib };
}

/** The shortest link between two outlines that cuts into no piece and no zone, or null when every one tried does. */
function clearPair(A: Node, B: Node, clear: (p: Point, q: Point) => boolean) {
  // Every few millimetres along each outline is plenty to find a way between two pieces.
  const sub = (P: Polygon) => { const step = Math.max(1, Math.ceil(P.length / 400)); return P.map((_, i) => i).filter(i => i % step === 0); };
  const ip = sub(A.pts), iq = sub(B.pts);
  // About 1600 candidates in all: a single start point (where the wire begins) tries that many ends on its own.
  const m = clearMove(ip.map(i => A.pts[i]), () => 0, iq.map(j => B.pts[j]), clear, Math.max(4, Math.ceil(1600 / ip.length)));
  if (!m) return null;
  const ia = ip[m.i], ib = iq[m.j];
  return { d: Math.hypot(A.pts[ia][0] - B.pts[ib][0], A.pts[ia][1] - B.pts[ib][1]), ia, ib };
}

export function simplifyPath(path: Polygon): Polygon {
  const R = (q: Point): Point => [Math.round(q[0] * 100) / 100, Math.round(q[1] * 100) / 100];
  const out: Polygon = [];
  for (const raw of path) {
    const q = R(raw);
    const n = out.length;
    if (n && out[n - 1][0] === q[0] && out[n - 1][1] === q[1]) continue;
    if (n > 1) {
      const a = out[n - 2], b = out[n - 1];
      const cross = (b[0] - a[0]) * (q[1] - b[1]) - (b[1] - a[1]) * (q[0] - b[0]);
      const dot = (b[0] - a[0]) * (q[0] - b[0]) + (b[1] - a[1]) * (q[1] - b[1]);
      if (Math.abs(cross) < 1e-6 && dot > 0) { out[n - 1] = q; continue; }
    }
    out.push(q);
  }
  return out;
}

export const pathLength = (p: Polygon): number => {
  let s = 0;
  for (let i = 1; i < p.length; i++) s += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
  return s;
};

/**
 * The wire cannot lift, so every contour is linked into one tree (shortest links first)
 * and the tree is walked as a single continuous stroke that crosses each link twice.
 * Each link is a cut too, so none may run through a piece: `field` holds every piece on the sheet, also the ones this
 * stroke does not cut (other rows), and a link that would cut one is replaced by the shortest one that does not.
 */
export function buildStroke(items: PlacedItem[], start: StartSpec, zones: Rect[] = [], field: Field = fieldOf(items, zones)): Stroke {
  const nodes: Node[] = [];
  const rootPts: Polygon = 'box' in start
    ? [[start.box.x, start.box.y], [start.box.x + start.box.w, start.box.y], [start.box.x + start.box.w, start.box.y + start.box.h], [start.box.x, start.box.y + start.box.h]]
    : [[start.x || 0, start.y || 0]];
  nodes.push({ pts: 'box' in start ? densify(rootPts, DENSIFY) : rootPts, part: -1, hole: false, bbox: bboxOf(rootPts) });
  items.forEach((it, pi) => {
    for (const c of it.outers) { const pts = densify(c, DENSIFY); nodes.push({ pts, part: pi, hole: false, bbox: bboxOf(pts) }); }
    for (const c of it.holes) { const pts = densify(c, DENSIFY); nodes.push({ pts, part: pi, hole: true, bbox: bboxOf(pts) }); }
  });
  const N = nodes.length;
  const uf = nodes.map((_, i) => i);
  const find = (i: number): number => { while (uf[i] !== i) i = uf[i] = uf[uf[i]]; return i; };
  const allowed = (a: number, b: number) => {
    const A = nodes[a], B = nodes[b];
    if (A.hole && B.hole) return false;
    if (!A.hole && !B.hole) return true;
    const hole = A.hole ? A : B, other = A.hole ? B : A;
    return hole.part === other.part || (other.pts.length > 1 && pointInPoly(other.pts[0], hole.pts));
  };
  const cache = new Map<number, Link>();
  // A link should keep its distance from every piece; one that only avoids cutting them is the fallback.
  const safe = (p: Point, q: Point) => blockedBy(p, q, field, { clear: field.clear }) === -1;
  const clear = (p: Point, q: Point) => blockedBy(p, q, field) === -1;
  const pairOf = (a: number, b: number): Link => {
    const lo = Math.min(a, b), hi = Math.max(a, b), k = lo * N + hi;
    let link = cache.get(k);
    if (!link) {
      const r = nearestPair(nodes[lo], nodes[hi]);
      link = { a: lo, b: hi, d: r.d, ia: r.ia, ib: r.ib, open: !safe(nodes[lo].pts[r.ia], nodes[hi].pts[r.ib]) };
      cache.set(k, link);
    }
    return link;
  };
  // Looking for the way around is the slow part, so it is done only for a link that would be chosen.
  const settle = (link: Link) => {
    const A = nodes[link.a], B = nodes[link.b];
    const r = clearPair(A, B, safe), close = r || !field.clear ? null : clearPair(A, B, clear);
    if (r) Object.assign(link, r);
    // One that passes close to a piece is taken only when no safe one is a metre shorter (the export check warns of it);
    // one that must cut through a piece or a corner only as the very last resort (the export check refuses it).
    else if (close) Object.assign(link, close, { d: close.d + CLOSE });
    else link.d += 1e6;
    link.open = false;
  };
  // Boruvka: each component takes its true nearest neighbour, using bbox gaps to skip far pairs.
  const links: Link[] = [];
  let comps = N;
  while (comps > 1) {
    const bestOf = new Map<number, Link>();
    for (let i = 0; i < N; i++) {
      const ri = find(i);
      const cand: [number, number][] = [];
      for (let j = 0; j < N; j++) {
        if (j !== i && find(j) !== ri && allowed(i, j)) cand.push([boxGap(nodes[i].bbox, nodes[j].bbox), j]);
      }
      cand.sort((p, q) => p[0] - q[0]);
      let cur = bestOf.get(ri);
      for (const [g, j] of cand) {
        if (cur && g >= cur.d) break;
        const pr = pairOf(i, j);
        if (!cur || pr.d < cur.d) { cur = pr; bestOf.set(ri, pr); }
      }
    }
    if (!bestOf.size) break;
    for (const pr of bestOf.values()) {
      // Its real length is longer than it looked: the component chooses again next round, with the true length.
      if (pr.open) { settle(pr); continue; }
      const ra = find(pr.a), rb = find(pr.b);
      if (ra !== rb) { uf[ra] = rb; links.push(pr); comps--; }
    }
  }
  interface Edge { to: number; at: number; there: number }
  const adj: Edge[][] = nodes.map(() => []);
  for (const l of links) {
    adj[l.a].push({ to: l.b, at: l.ia, there: l.ib });
    adj[l.b].push({ to: l.a, at: l.ib, there: l.ia });
  }
  const path: Polygon = [], bridges: [Point, Point][] = [], order: number[] = [];
  const seen = new Uint8Array(N);
  const reached = new Set<number>();
  // An explicit stack: a long chain of contours must not run out of call stack.
  interface Frame { n: number; entry: number; k: number; at: Map<number, Edge[]>; pending: Edge[]; pos: number }
  const enter = (n: number, from: number, entry: number): Frame => {
    seen[n] = 1;
    if (nodes[n].part >= 0 && !reached.has(nodes[n].part)) { reached.add(nodes[n].part); order.push(nodes[n].part); }
    const at = new Map<number, Edge[]>();
    for (const e of adj[n]) {
      if (e.to === from) continue;
      if (!at.has(e.at)) at.set(e.at, []);
      at.get(e.at)!.push(e);
    }
    return { n, entry, k: 0, at, pending: [], pos: 0 };
  };
  const stack: Frame[] = [enter(0, -1, 0)];
  while (stack.length) {
    const f = stack[stack.length - 1], P = nodes[f.n].pts, L = P.length;
    if (f.pos < f.pending.length) {
      const e = f.pending[f.pos++];
      bridges.push([P[(f.entry + f.k) % L], nodes[e.to].pts[e.there]]);
      stack.push(enter(e.to, f.n, e.there));
      continue;
    }
    if (f.pending.length) { f.pending = []; f.pos = 0; f.k++; }
    if (f.k < L) {
      const idx = (f.entry + f.k) % L;
      path.push(P[idx]);
      const list = f.at.get(idx);
      if (list) f.pending = list;
      else f.k++;
      continue;
    }
    path.push(P[f.entry]);
    stack.pop();
    const parent = stack[stack.length - 1];
    if (parent) {
      const Q = nodes[parent.n].pts;
      path.push(Q[(parent.entry + parent.k) % Q.length]);
    }
  }
  const unlinked = seen.reduce((s, v) => s + (v ? 0 : 1), 0);
  return { path: simplifyPath(path), bridges, unlinked, order };
}
