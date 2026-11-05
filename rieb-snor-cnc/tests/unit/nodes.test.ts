import { describe, expect, it } from 'vitest';
import { addNodes, allNodes, deleteNodes, moveNodes, nearestSegment, segmentKinds, setSegments, splitAt } from '../../src/engines/vector-engine/nodes';
import { cubics, flatten } from '../../src/engines/vector-engine/path';
import type { Subpath } from '../../src/engines/vector-engine/types';

const square: Subpath = { closed: true, nodes: [{ p: [0, 0] }, { p: [10, 0] }, { p: [10, 10] }, { p: [0, 10] }] };
/** A closed curve: a circle-like shape of four arcs. */
const k = 5.5228;
const round: Subpath = {
  closed: true,
  nodes: [
    { p: [10, 0], i: [10 - k, 0], o: [10 + k, 0] },
    { p: [20, 10], i: [20, 10 - k], o: [20, 10 + k] },
    { p: [10, 20], i: [10 + k, 20], o: [10 - k, 20] },
    { p: [0, 10], i: [0, 10 + k], o: [0, 10 - k] }
  ]
};

/** Largest distance from any point of `a` to the polyline of `b`, sampled finely. */
function deviation(a: Subpath, b: Subpath): number {
  const pa = flatten(a, 0.001), pb = flatten(b, 0.001);
  let worst = 0;
  for (const p of pa) {
    let best = Infinity;
    for (const q of pb) best = Math.min(best, Math.hypot(p[0] - q[0], p[1] - q[1]));
    worst = Math.max(worst, best);
  }
  return worst;
}

describe('Shape tool node editing', () => {
  it('adds a node in the middle of a straight segment', () => {
    const { subpaths, added } = addNodes([square], [[0, 0]]);
    expect(subpaths[0].nodes.map(n => n.p)).toEqual([[0, 0], [5, 0], [10, 0], [10, 10], [0, 10]]);
    expect(added).toEqual([[0, 1]]);
    expect(square.nodes).toHaveLength(4);
  });

  it('adds a node on the closing segment of a closed subpath', () => {
    const { subpaths } = addNodes([square], [[0, 3]]);
    expect(subpaths[0].nodes.map(n => n.p)).toEqual([[0, 0], [10, 0], [10, 10], [0, 10], [0, 5]]);
  });

  it('splits curves without changing their shape', () => {
    const { subpaths, added } = addNodes([round], allNodes([round]));
    expect(subpaths[0].nodes).toHaveLength(8);
    expect(added).toHaveLength(4);
    expect(deviation(subpaths[0], round)).toBeLessThan(0.01);
    expect(deviation(round, subpaths[0])).toBeLessThan(0.01);
    // The closing arc wrote the first node's incoming handle.
    expect(subpaths[0].nodes[0].i).not.toEqual(round.nodes[0].i);
  });

  it('adds nothing after the last node of an open subpath', () => {
    const line: Subpath = { closed: false, nodes: [{ p: [0, 0] }, { p: [10, 0] }] };
    const { subpaths, added } = addNodes([line], [[0, 1]]);
    expect(subpaths[0]).toBe(line);
    expect(added).toEqual([]);
  });

  it('deletes nodes, dropping subpaths that become too small', () => {
    expect(deleteNodes([square], [[0, 1]])[0]).toEqual({ closed: true, nodes: [{ p: [0, 0] }, { p: [10, 10] }, { p: [0, 10] }] });
    const two = deleteNodes([square], [[0, 1], [0, 2]]);
    expect(two[0].closed).toBe(false);
    expect(deleteNodes([square], [[0, 0], [0, 1], [0, 2]])).toEqual([]);
    expect(deleteNodes([square, round], [[1, 0]])[0]).toBe(square);
  });

  it('makes segments straight or curved around the chosen nodes', () => {
    const straight = setSegments([round], [[0, 1]], 'line')[0];
    expect(straight.nodes[0].o).toBeUndefined();
    expect(straight.nodes[1].i).toBeUndefined();
    expect(straight.nodes[1].o).toBeUndefined();
    expect(straight.nodes[2].i).toBeUndefined();
    expect(straight.nodes[2].o).toEqual(round.nodes[2].o);
    const curved = setSegments([square], [[0, 0]], 'curve')[0];
    expect(curved.nodes[0].o).toBeDefined();
    expect(curved.nodes[3].o).toBeDefined();
    // A new curve has its handles on the line, so the outline does not move.
    expect(deviation(curved, square)).toBeLessThan(1e-6);
    expect(cubics(curved)).toHaveLength(4);
  });

  it('tells which kinds of segment touch the chosen nodes', () => {
    expect(segmentKinds([square], [[0, 0]])).toEqual({ curves: false, lines: true });
    expect(segmentKinds([round], [[0, 2]])).toEqual({ curves: true, lines: false });
  });

  it('moves nodes with their handles, or one handle alone', () => {
    const moved = moveNodes([round], [[0, 0]], 2, 3)[0];
    expect(moved.nodes[0]).toEqual({ p: [12, 3], i: [12 - k, 3], o: [12 + k, 3] });
    expect(moved.nodes[1]).toBe(round.nodes[1]);
    const handle = moveNodes([round], [[0, 0]], 0, 4, 'o')[0];
    expect(handle.nodes[0]).toEqual({ p: [10, 0], i: [10 - k, 0], o: [10 + k, 4] });
  });

  it('adds a node where a curve is clicked, keeping its shape', () => {
    const near = nearestSegment([round], [17.07, 2.93])!;
    expect(near.ref).toEqual([0, 0]);
    expect(near.dist).toBeLessThan(0.05);
    const { subpaths, added } = splitAt([round], near.ref, near.t);
    expect(added).toEqual([0, 1]);
    expect(subpaths[0].nodes).toHaveLength(5);
    expect(Math.hypot(subpaths[0].nodes[1].p[0] - 17.07, subpaths[0].nodes[1].p[1] - 2.93)).toBeLessThan(0.05);
    expect(deviation(subpaths[0], round)).toBeLessThan(0.01);
    expect(splitAt([{ closed: false, nodes: [{ p: [0, 0] }, { p: [1, 0] }] }], [0, 1], 0.5).added).toBeNull();
  });
});
