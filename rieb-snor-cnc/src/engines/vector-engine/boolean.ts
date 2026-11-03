import ClipperLib from 'clipper-lib';
import { polyArea } from '../geometry-engine/geometry';
import type { Point, Polygon } from '../../types/geometry';

/**
 * Polygon unions on an integer grid (Clipper). 10 000 units per mm keeps every point within 0.1 µm,
 * far below the 0.04 mm the curves are flattened to.
 */
const SCALE = 1e4;
export type FillRule = 'evenodd' | 'nonzero';

const toPath = (p: Polygon): ClipperLib.Path => p.map(([x, y]) => ({ X: Math.round(x * SCALE), Y: Math.round(y * SCALE) }));
const fromPath = (p: ClipperLib.Path): Polygon => p.map(q => [q.X / SCALE, q.Y / SCALE] as Point);
const fill = (r: FillRule) => (r === 'nonzero' ? ClipperLib.PolyFillType.pftNonZero : ClipperLib.PolyFillType.pftEvenOdd);

/**
 * The area covered by `polys`, as non-overlapping outlines and holes. Overlaps and self-crossings are resolved,
 * touching pieces merge, and slivers thinner than `clean` mm along an edge are removed.
 * Under 'nonzero' overlapping contours add up (how fonts are drawn); under 'evenodd' every crossing toggles.
 */
export function unionPolygons(polys: Polygon[], rule: FillRule = 'nonzero', clean = 0.002): Polygon[] {
  const c = new ClipperLib.Clipper();
  const paths = polys.filter(p => p.length >= 3).map(toPath);
  if (!paths.length) return [];
  c.AddPaths(paths, ClipperLib.PolyType.ptSubject, true);
  const out: ClipperLib.Paths = [];
  c.Execute(ClipperLib.ClipType.ctUnion, out, fill(rule), fill(rule));
  const cleaned = clean > 0 ? ClipperLib.Clipper.CleanPolygons(out, clean * SCALE) : out;
  return cleaned.filter(p => p.length >= 3).map(fromPath).filter(p => Math.abs(polyArea(p)) > 1e-6);
}

/** Union of several regions, each first resolved under its own fill rule. */
export function unionRegions(regions: { polys: Polygon[]; rule: FillRule }[]): Polygon[] {
  // A resolved region has outlines one way round and holes the other, so the regions then combine under non-zero.
  return unionPolygons(regions.flatMap(r => unionPolygons(r.polys, r.rule, 0)), 'nonzero');
}
