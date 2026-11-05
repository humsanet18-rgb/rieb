import type { Point } from '../../types/geometry';
import type { Subpath, VNode } from './types';

/**
 * Node editing for the Shape tool: the operations CorelDRAW's Shape tool and Illustrator's Direct Selection offer on the
 * nodes of one curve. Everything works on local coordinates (before the item's matrix) and returns new subpaths; the
 * input is never changed. A node is named by [subpath index, node index].
 */
export type NodeRef = [number, number];

const lerp = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const same = (a: NodeRef, b: NodeRef) => a[0] === b[0] && a[1] === b[1];
export const hasNode = (list: NodeRef[], r: NodeRef): boolean => list.some(x => same(x, r));

/** The node after `n` along the subpath, or -1 at the end of an open subpath. */
export function nextNode(s: Subpath, n: number): number {
  return n + 1 < s.nodes.length ? n + 1 : s.closed && s.nodes.length > 1 ? 0 : -1;
}
/** The node before `n`, or -1 at the start of an open subpath. */
export function prevNode(s: Subpath, n: number): number {
  return n > 0 ? n - 1 : s.closed && s.nodes.length > 1 ? s.nodes.length - 1 : -1;
}

/** True when the segment from `a` to `b` is a curve rather than a straight line. */
export const isCurve = (a: VNode, b: VNode): boolean => !!a.o || !!b.i;

/**
 * Splits the segment from `a` to `b` at `t` (0–1). A curve keeps exactly its shape (de Casteljau's construction); a
 * straight segment stays straight. Returns the changed ends and the new node between them.
 */
function splitSegment(a: VNode, b: VNode, t: number): { a: VNode; mid: VNode; b: VNode } {
  if (!isCurve(a, b)) return { a, mid: { p: lerp(a.p, b.p, t) }, b };
  const p1 = a.o ?? a.p, p2 = b.i ?? b.p;
  const q0 = lerp(a.p, p1, t), q1 = lerp(p1, p2, t), q2 = lerp(p2, b.p, t);
  const r0 = lerp(q0, q1, t), r1 = lerp(q1, q2, t);
  return { a: { ...a, o: q0 }, mid: { i: r0, p: lerp(r0, r1, t), o: r1 }, b: { ...b, i: q2 } };
}

/**
 * Adds a node in the middle of the segment that starts at each chosen node. The last node of an open subpath has no
 * segment after it and adds nothing. Returns the added nodes, so they can become the new choice.
 */
export function addNodes(list: Subpath[], refs: NodeRef[]): { subpaths: Subpath[]; added: NodeRef[] } {
  const added: NodeRef[] = [];
  const subpaths = list.map((s, si) => {
    const split = new Set(refs.filter(r => r[0] === si && nextNode(s, r[1]) >= 0).map(r => r[1]));
    if (!split.size) return s;
    const nodes: VNode[] = s.nodes.map(n => ({ ...n }));
    const out: VNode[] = [];
    // The closing segment of a closed subpath changes node 0's incoming handle, which is already in `out`.
    let firstIn: Point | undefined;
    for (let k = 0; k < nodes.length; k++) {
      out.push(nodes[k]);
      if (!split.has(k)) continue;
      const m = nextNode(s, k), r = splitSegment(nodes[k], nodes[m], 0.5);
      out[out.length - 1] = r.a;
      out.push(r.mid);
      if (m === 0) firstIn = r.b.i; else nodes[m] = r.b;
      added.push([si, out.length - 1]);
    }
    if (firstIn) out[0] = { ...out[0], i: firstIn };
    return { ...s, nodes: out };
  });
  return { subpaths, added };
}

/** Adds one node on the segment after `ref`, at `t` along it: where the operator double-clicked the curve. */
export function splitAt(list: Subpath[], ref: NodeRef, t: number): { subpaths: Subpath[]; added: NodeRef | null } {
  const s = list[ref[0]], m = s ? nextNode(s, ref[1]) : -1;
  if (!s || m < 0) return { subpaths: list, added: null };
  const r = splitSegment(s.nodes[ref[1]], s.nodes[m], Math.min(1, Math.max(0, t)));
  const nodes = s.nodes.slice();
  nodes[ref[1]] = r.a;
  nodes[m] = r.b;
  nodes.splice(ref[1] + 1, 0, r.mid);
  return { subpaths: list.map((x, i) => (i === ref[0] ? { ...x, nodes } : x)), added: [ref[0], ref[1] + 1] };
}

const bezier = (a: VNode, b: VNode, t: number): Point => {
  const p1 = a.o ?? a.p, p2 = b.i ?? b.p, u = 1 - t;
  const k0 = u * u * u, k1 = 3 * u * u * t, k2 = 3 * u * t * t, k3 = t * t * t;
  return [k0 * a.p[0] + k1 * p1[0] + k2 * p2[0] + k3 * b.p[0], k0 * a.p[1] + k1 * p1[1] + k2 * p2[1] + k3 * b.p[1]];
};

/** The segment closest to a point, and where along it: for adding a node where the curve was clicked. */
export function nearestSegment(list: Subpath[], pt: Point): { ref: NodeRef; t: number; dist: number } | null {
  let best: { ref: NodeRef; t: number; dist: number } | null = null;
  list.forEach((s, si) => {
    s.nodes.forEach((a, k) => {
      const m = nextNode(s, k);
      if (m < 0) return;
      const b = s.nodes[m];
      // A coarse pass, then a finer one around the best sample.
      let bt = 0, bd = Infinity;
      for (let i = 0; i <= 48; i++) {
        const q = bezier(a, b, i / 48), d = Math.hypot(q[0] - pt[0], q[1] - pt[1]);
        if (d < bd) { bd = d; bt = i / 48; }
      }
      for (let i = -12; i <= 12; i++) {
        const t = Math.min(1, Math.max(0, bt + i / 576)), q = bezier(a, b, t), d = Math.hypot(q[0] - pt[0], q[1] - pt[1]);
        if (d < bd) { bd = d; bt = t; }
      }
      if (!best || bd < best.dist) best = { ref: [si, k], t: bt, dist: bd };
    });
  });
  return best;
}

/**
 * Deletes the chosen nodes. The curve closes over the gap; a subpath left with fewer than two nodes is removed, and a
 * closed one left with two becomes an open line, since two nodes cannot enclose anything.
 */
export function deleteNodes(list: Subpath[], refs: NodeRef[]): Subpath[] {
  const out: Subpath[] = [];
  list.forEach((s, si) => {
    const nodes = s.nodes.filter((_, k) => !hasNode(refs, [si, k]));
    if (nodes.length === s.nodes.length) { out.push(s); return; }
    if (nodes.length < 2) return;
    out.push({ closed: s.closed && nodes.length > 2, nodes });
  });
  return out;
}

/**
 * Makes the segments on either side of each chosen node straight (`'line'`) or curved (`'curve'`). A new curve gets
 * handles a third of the way along the segment, so its shape does not change until a handle is dragged.
 */
export function setSegments(list: Subpath[], refs: NodeRef[], kind: 'line' | 'curve'): Subpath[] {
  return list.map((s, si) => {
    const chosen = refs.filter(r => r[0] === si).map(r => r[1]);
    if (!chosen.length) return s;
    const nodes = s.nodes.map(n => ({ ...n }));
    const segment = (k: number) => {
      const m = nextNode(s, k);
      if (m < 0) return;
      const a = nodes[k], b = nodes[m];
      if (kind === 'line') { delete a.o; delete b.i; return; }
      if (!a.o) a.o = lerp(a.p, b.p, 1 / 3);
      if (!b.i) b.i = lerp(a.p, b.p, 2 / 3);
    };
    for (const k of chosen) {
      segment(k);
      const before = prevNode(s, k);
      if (before >= 0) segment(before);
    }
    return { ...s, nodes };
  });
}

/** What can be dragged with the Shape tool: a node (with its handles) or one of its handles alone. */
export type NodePart = 'p' | 'i' | 'o';

/**
 * Moves the chosen nodes by (dx, dy) in local coordinates, with their handles, so the curve keeps its shape around them.
 * With `part` 'i' or 'o' only that handle of the one node `refs[0]` moves.
 */
export function moveNodes(list: Subpath[], refs: NodeRef[], dx: number, dy: number, part: NodePart = 'p'): Subpath[] {
  const add = (q: Point | undefined): Point | undefined => (q ? [q[0] + dx, q[1] + dy] : q);
  return list.map((s, si) => {
    if (!refs.some(r => r[0] === si)) return s;
    return {
      ...s,
      nodes: s.nodes.map((n, k) => {
        if (!hasNode(refs, [si, k])) return n;
        if (part === 'i') return n.i ? { ...n, i: add(n.i) } : n;
        if (part === 'o') return n.o ? { ...n, o: add(n.o) } : n;
        const moved: VNode = { p: add(n.p)! };
        if (n.i) moved.i = add(n.i);
        if (n.o) moved.o = add(n.o);
        return moved;
      })
    };
  });
}

/** Every node of the subpaths, in order. */
export const allNodes = (list: Subpath[]): NodeRef[] => list.flatMap((s, si) => s.nodes.map((_, k): NodeRef => [si, k]));

/** Whether any segment touching the chosen nodes is a curve, and whether any is straight: what Make straight / Make curved can do. */
export function segmentKinds(list: Subpath[], refs: NodeRef[]): { curves: boolean; lines: boolean } {
  let curves = false, lines = false;
  for (const [si, k] of refs) {
    const s = list[si];
    if (!s?.nodes[k]) continue;
    for (const a of [prevNode(s, k), k]) {
      const b = a < 0 ? -1 : nextNode(s, a);
      if (a < 0 || b < 0) continue;
      if (isCurve(s.nodes[a], s.nodes[b])) curves = true; else lines = true;
    }
  }
  return { curves, lines };
}
