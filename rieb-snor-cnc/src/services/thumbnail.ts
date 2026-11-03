import { placed, walk } from '../engines/vector-engine/document';
import { flatten, simplifyPoints } from '../engines/vector-engine/path';
import type { Point, Polygon } from '../types/geometry';
import type { Project } from '../types/project';

/** A small outline drawing of a project, on a grid of `GRID` units along its longer side. */
export interface Thumb { w: number; h: number; d: string }

const GRID = 120, MAX_CHARS = 12_000;

/** Visible outlines on the design page, or else the imported designs side by side. */
function rings(p: Project): { pts: Polygon; closed: boolean }[] {
  const out: { pts: Polygon; closed: boolean }[] = [];
  for (const layer of p.document?.layers ?? []) {
    if (!layer.visible) continue;
    for (const { item } of walk(layer.items)) {
      if (item.type !== 'path' || item.hidden) continue;
      for (const s of placed(item)) out.push({ pts: flatten(s, 0.5), closed: s.closed });
    }
  }
  if (out.length) return out;
  let x = 0;
  for (const d of p.designs) {
    const b = d.parts.reduce((m, q) => ({ x0: Math.min(m.x0, q.bbox.x0), y0: Math.min(m.y0, q.bbox.y0), x1: Math.max(m.x1, q.bbox.x1) }), { x0: Infinity, y0: Infinity, x1: -Infinity });
    if (!Number.isFinite(b.x0)) continue;
    for (const part of d.parts) for (const r of [...part.outers, ...part.holes]) out.push({ pts: r.map(q => [q[0] - b.x0 + x, q[1] - b.y0] as Point), closed: true });
    x += b.x1 - b.x0 + 10;
  }
  return out;
}

/**
 * The project's outlines scaled to a thumbnail, largest first, and cut off before the drawing grows past a size that
 * keeps the project list small. Undefined when there is nothing to draw.
 */
export function projectThumb(p: Project): Thumb | undefined {
  const list = rings(p).filter(r => r.pts.length > 1);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of list) for (const [x, y] of r.pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  if (!list.length || !(x1 > x0 || y1 > y0)) return undefined;
  const k = GRID / Math.max(x1 - x0, y1 - y0);
  const scaled = list.map(r => {
    const pts = simplifyPoints(r.pts.map(([x, y]) => [Math.round((x - x0) * k), Math.round((y - y0) * k)] as Point), 0.5)
      .filter((q, i, a) => i === 0 || q[0] !== a[i - 1][0] || q[1] !== a[i - 1][1]);
    const xs = pts.map(q => q[0]), ys = pts.map(q => q[1]);
    return { pts, closed: r.closed, size: Math.max(...xs) - Math.min(...xs) + Math.max(...ys) - Math.min(...ys) };
  }).filter(r => r.pts.length > 1).sort((a, b) => b.size - a.size);
  let d = '';
  for (const r of scaled) {
    const s = 'M' + r.pts.map(q => `${q[0]} ${q[1]}`).join('L') + (r.closed ? 'Z' : '');
    if (d.length + s.length > MAX_CHARS) break;
    d += s;
  }
  return d ? { w: Math.max(1, Math.round((x1 - x0) * k)), h: Math.max(1, Math.round((y1 - y0) * k)), d } : undefined;
}
