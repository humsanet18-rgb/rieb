import type { BBox, PlacedItem, Point, Polygon, Rect, StartSpec, Stroke } from '../../types/geometry';
import type { CutOptions, CutOrder } from '../../types/project';
import { bboxOf, densify, pointInPoly } from '../geometry-engine/geometry';
import { blockedBy, cheapest, clearMove, fieldOf, pieceAt, type Field } from './clearance';
import { CutLines, type Place } from './cutlines';
import { buildStroke, simplifyPath } from './stroke';

const box = (it: PlacedItem) => bboxOf(it.outers.flat());
const inside = (a: BBox, b: BBox) => a.x0 >= b.x0 && a.x1 <= b.x1 && a.y0 >= b.y0 && a.y1 <= b.y1;

/** Pieces whose centre falls inside the first piece's band belong to the same row or column. */
function bands(list: number[], boxes: BBox[], axis: 'x' | 'y'): number[][] {
  const lo = axis === 'y' ? 'y0' : 'x0', hi = axis === 'y' ? 'y1' : 'x1', across = axis === 'y' ? 'x0' : 'y0';
  const centre = (i: number) => (boxes[i][lo] + boxes[i][hi]) / 2;
  const out: number[][] = [];
  let limit = -Infinity;
  for (const i of [...list].sort((a, b) => centre(a) - centre(b))) {
    if (!out.length || centre(i) > limit) { out.push([i]); limit = boxes[i][hi]; }
    else out[out.length - 1].push(i);
  }
  for (const b of out) b.sort((p, q) => boxes[p][across] - boxes[q][across]);
  return out;
}

/** Rows (or columns) of free pieces in cutting order, plus the letter each island sits inside, or -1. */
function plan(items: PlacedItem[], order: Exclude<CutOrder, 'shortest'>): { rows: number[][]; roots: number[] } {
  const boxes = items.map(box);
  const host = items.map((it, i) => items.findIndex((o, j) => j !== i && inside(boxes[i], boxes[j]) && o.holes.some(h => pointInPoly(it.outers[0][0], h))));
  const roots = host.map(h => {
    if (h < 0) return -1;
    let root = h;
    while (host[root] >= 0) root = host[root];
    return root;
  });
  const rows = bands(items.map((_, i) => i).filter(i => host[i] < 0), boxes, order === 'columns' ? 'x' : 'y');
  return { rows: order === 'snake' ? rows.map((r, i) => (i % 2 ? [...r].reverse() : r)) : rows, roots };
}

/** An island stays with the letter around it: the wire can only reach it through that letter. */
function attach(groups: number[][], roots: number[]): number[][] {
  roots.forEach((root, i) => { if (root >= 0) groups.find(g => g.includes(root))?.push(i); });
  return groups;
}

/** The order groups are cut in. */
export function cutGroups(items: PlacedItem[], order: Exclude<CutOrder, 'shortest'>): number[][] {
  const { rows, roots } = plan(items, order);
  return attach(order === 'snake' ? rows.flat().map(x => [x]) : rows, roots);
}

/** The rows or columns the wire works through, the same grouping the stroke is built from. */
export function cutRows(items: PlacedItem[], order: Exclude<CutOrder, 'shortest'>): number[][] {
  const { rows, roots } = plan(items, order);
  return attach(rows, roots);
}

interface Link { a: Point; b: Point; retrace: Polygon }

/** The cheapest move of all, clear or not. */
function cheapestMove(from: Place[], goals: Point[]): { i: number; j: number } {
  const G = goals.length;
  const [k] = cheapest(from.length * G, k => {
    const s = from[Math.floor(k / G)], g = goals[k % G];
    return s.cost + Math.hypot(s.p[0] - g[0], s.p[1] - g[1]);
  }, 1);
  return { i: Math.floor(k / G), j: k % G };
}

/** How many places along the cut lines to leave from, and places on the next group to arrive at, and their spacing. */
const SOURCES = 1000, TARGETS = 1000, STEP = 2.5;
const every = <T>(list: T[], most: number): T[] => { const k = Math.max(1, Math.ceil(list.length / most)); return list.filter((_, i) => i % k === 0); };

/** How many moves a quick look tries before it says a group cannot be reached yet. */
const LOOK = 1500;

/**
 * Leaves the finished groups for the next one: first along lines already cut, where the wire removes no new foam (the
 * shortest way there, any way round), then one new straight move that keeps clear of every piece.
 * Without `anyway` it only looks (a limited number of moves, from lines cut after `since` only: whether a move is clear
 * never changes, so the older lines were already looked at) and gives null when it finds none. With `anyway` it looks
 * everywhere and, failing that, settles for a move that passes close to a piece, or even through one, as the very last
 * resort.
 */
function bestLink(lines: CutLines, targets: PlacedItem[], field: Field, anyway: boolean, since = 0): Link | null {
  const goals = every(targets.flatMap(t => t.outers.flatMap(c => densify(c, STEP))), TARGETS);
  const all = lines.places(STEP, anyway ? 0 : since), aim = bboxOf(goals);
  if (!all.length) return null;
  const toAim = (p: Point) => Math.hypot(Math.max(aim.x0 - p[0], 0, p[0] - aim.x1), Math.max(aim.y0 - p[1], 0, p[1] - aim.y1));
  // The places it would be cheapest to leave from if a straight move from them were clear, and some from everywhere.
  const near = cheapest(all.length, i => all[i].cost + toAim(all[i].p), SOURCES).map(i => all[i]);
  const spread = every(all, SOURCES);
  const safe = (p: Point, q: Point) => blockedBy(p, q, field, { clear: field.clear }) === -1;
  const clear = (p: Point, q: Point) => blockedBy(p, q, field) === -1;
  type Tier = [Place[], number, (p: Point, q: Point) => boolean];
  const tiers: Tier[] = [[near, 6, safe], [near, 24, safe], [spread, 12, safe]];
  // Then one that passes close to a piece without cutting it (the export check warns of it).
  if (anyway && field.clear) tiers.push([near, 6, clear], [near, 24, clear], [spread, 12, clear]);
  for (const [from, perStart, ok] of tiers) {
    const m = clearMove(from.map(s => s.p), i => from[i].cost, goals, ok, perStart, anyway ? Infinity : LOOK);
    if (m) return { a: from[m.i].p, b: goals[m.j], retrace: lines.way(from[m.i]) };
  }
  if (!anyway) return null;
  // A move that cuts into a piece stays only as the very last resort; the export check refuses it.
  const m = cheapestMove(near, goals);
  return { a: near[m.i].p, b: goals[m.j], retrace: lines.way(near[m.i]) };
}

/**
 * The parts of a group its stroke joins with moves that keep clear of every piece, in the group's order: a move that
 * does not is where the group comes apart. Each island stays with the letter around it.
 */
function joined(g: number[], s: Stroke, items: PlacedItem[], field: Field): number[][] {
  const uf = g.map((_, k) => k), at = new Map(g.map((i, k) => [i, k]));
  const find = (k: number): number => { while (uf[k] !== k) k = uf[k] = uf[uf[k]]; return k; };
  const join = (a: number, b: number) => { uf[find(a)] = find(b); };
  plan(g.map(i => items[i]), 'rows').roots.forEach((root, k) => { if (root >= 0) join(k, root); });
  for (const [p, q] of s.bridges) {
    if (blockedBy(p, q, field, { clear: field.clear }) !== -1) continue;
    const a = pieceAt(p, field, g), b = pieceAt(q, field, g);
    if (a >= 0 && b >= 0) join(at.get(a)!, at.get(b)!);
  }
  const parts = new Map<number, number[]>();
  g.forEach((i, k) => { const r = find(k); if (!parts.has(r)) parts.set(r, []); parts.get(r)!.push(i); });
  return [...parts.values()];
}

/**
 * Finishes each group before moving on, as far as the wire can get round safely, then optionally goes home.
 *
 * Where it cannot (pieces laid out freely rather than in rows, so a group sits wedged among pieces of later ones), the
 * group is cut together with the next one, as one tree that steps from neighbour to neighbour. When even that does not
 * help, the order is given up for what is left, which is cut as the shortest order cuts a sheet: never through or close
 * to a piece is worth more than the order.
 */
function chain(groups: number[][], items: PlacedItem[], start: StartSpec, zones: Rect[], returnHome: boolean, field: Field): Stroke {
  // Every piece on the sheet is in the way of every link, whichever group is being cut.
  const clear = field.clear, pick = (g: number[]) => g.map(i => items[i]);
  const queue = groups.map(g => [...g]), merged = new WeakSet<number[]>();
  const path: Polygon = [], bridges: [Point, Point][] = [], order: number[] = [], lines = new CutLines();
  // `rest`: the order has been given up for what is left. `waited`: groups put back since the wire last cut one.
  let unlinked = 0, merges = groups.length, rest = false, waited = 0;
  interface Try { link: Link | null; next: Stroke; bad: number[] }
  // How much had been cut when a group was last found out of reach.
  const looked = new WeakMap<number[], number>();
  // The way into a group and the stroke round it, with the pieces its moves cut into or pass too close to.
  const attempt = (g: number[], anyway: boolean): Try | null => {
    const link = lines.size ? bestLink(lines, pick(g), field, anyway, looked.get(g) ?? 0) : null;
    if (lines.size && !link) { looked.set(g, lines.size); return null; }
    const next = buildStroke(pick(g), link ? { x: link.b[0], y: link.b[1] } : start, zones, field);
    const moves = link ? [[link.a, link.b] as [Point, Point], ...next.bridges] : next.bridges;
    return { link, next, bad: moves.map(([p, q]) => blockedBy(p, q, field, { clear })).filter(i => i !== -1) };
  };
  // A group whose pieces cannot all be joined by straight moves that keep clear of the pieces between them (a tall
  // letter of another row in the way) is cut in parts, split only where it has to be: each part is then reached along
  // lines already cut, which cuts nothing new. The part the way in reaches comes first.
  const split = (t: Try): boolean => {
    const g = queue[0];
    if (g.length < 2) return false;
    const parts = joined(g, t.next, items, field);
    if (parts.length < 2) return false;
    const first = g[t.next.order[0]];
    parts.sort((a, b) => Number(b.includes(first)) - Number(a.includes(first)));
    queue.splice(0, 1, ...parts);
    return true;
  };
  const merge = () => {
    const both = [...queue[0], ...queue[1]];
    merged.add(both);
    queue.splice(0, 2, both);
  };
  const giveUpOrder = () => {
    rest = true;
    queue.splice(0, queue.length, queue.flat());
  };
  while (queue.length) {
    let t = attempt(queue[0], false);
    if (t && !t.bad.length) { cut(t); continue; }
    const g = queue[0];
    if (t && merged.has(g)) {
      // Merged, and still a move inside it is in the way of a piece. Merging on helps only when that piece waits in
      // the next groups.
      const later = new Set(queue.slice(1).flat());
      if (merges-- > 0 && queue.length > 1 && t.bad.every(i => later.has(i))) merge();
      else giveUpOrder();
      continue;
    }
    if (t && split(t)) continue;
    if (!rest) {
      if (queue.length > 1 && merges-- > 0) merge();
      else giveUpOrder();
      continue;
    }
    // What is left, in parts that cut pieces keep apart: one the wire cannot reach yet waits for the others.
    if (queue.length > 1 && waited < queue.length) {
      queue.push(queue.shift()!);
      waited++;
      continue;
    }
    // Nothing left can be reached safely: the best there is, which the export check reports.
    t = attempt(g, true)!;
    if (t.bad.length && split(t)) continue;
    cut(t);
  }
  // Home by the shortest way along lines already cut.
  if (returnHome && lines.size) path.push(...lines.home());
  return { path: simplifyPath(path), bridges, unlinked, order };

  function cut({ link, next }: Try) {
    const g = queue.shift()!;
    waited = 0;
    const along = link ? [...link.retrace, link.b, ...next.path] : next.path;
    path.push(...along);
    lines.add(along);
    if (link) bridges.push([link.a, link.b], ...next.bridges.filter(([p, q]) => Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.01));
    else bridges.push(...next.bridges);
    order.push(...next.order.map(i => g[i]));
    unlinked += next.unlinked;
  }
}

/**
 * The whole sheet as one continuous stroke. `clear` is the distance (mm) every move between cuts keeps from the pieces
 * where it can (see clearanceFor); 0 asks only that no move cuts through one.
 */
export function buildCut(items: PlacedItem[], start: StartSpec, zones: Rect[], cut: CutOptions, clear = 0): Stroke {
  const field = fieldOf(items, zones, clear);
  if (cut.order === 'shortest') return buildStroke(items, start, zones, field);
  if (items.length < 2) return { ...buildStroke(items, start, zones, field), rows: items.map((_, i) => [i]) };
  return { ...chain(cutGroups(items, cut.order), items, start, zones, cut.returnHome, field), rows: cutRows(items, cut.order) };
}

/** Length of moves along a line that was already cut, where the wire removes no new foam. */
export function retraceLength(path: Polygon): number {
  const seen = new Set<string>();
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], p = `${a[0]},${a[1]}`, q = `${b[0]},${b[1]}`, key = p < q ? p + ' ' + q : q + ' ' + p;
    if (seen.has(key)) total += Math.hypot(b[0] - a[0], b[1] - a[1]);
    else seen.add(key);
  }
  return total;
}
