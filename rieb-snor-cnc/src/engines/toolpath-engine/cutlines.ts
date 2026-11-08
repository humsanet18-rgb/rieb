import type { Point, Polygon } from '../../types/geometry';

/** A place on the lines already cut: how far the wire travels along them to get there, from which point of them. */
export interface Place { p: Point; cost: number; via: number; between: boolean }

/**
 * The lines the wire has cut so far, joined where they meet. The wire can travel along any of them, either way, without
 * cutting anything new: this finds the shortest way along them to anywhere on them, which is often far shorter than
 * going back the way it came (round every letter again).
 */
export class CutLines {
  private readonly ids = new Map<string, number>();
  private readonly pts: Point[] = [];
  private readonly next: number[][] = [];
  private at = -1;
  private dist = new Float64Array(0);
  private prev = new Int32Array(0);

  get size(): number { return this.pts.length; }
  /** Where the wire is. */
  get position(): Point { return this.pts[this.at]; }

  private id(p: Point): number {
    const key = `${Math.round(p[0] * 100)},${Math.round(p[1] * 100)}`;
    let i = this.ids.get(key);
    if (i === undefined) { i = this.pts.length; this.ids.set(key, i); this.pts.push(p); this.next.push([]); }
    return i;
  }

  /** The wire has just cut (or travelled along) these lines, from where it was. */
  add(path: Polygon): void {
    for (const p of path) {
      const i = this.id(p);
      if (this.at >= 0 && this.at !== i && !this.next[i].includes(this.at)) { this.next[i].push(this.at); this.next[this.at].push(i); }
      this.at = i;
    }
  }

  private far(i: number, j: number): number { return Math.hypot(this.pts[i][0] - this.pts[j][0], this.pts[i][1] - this.pts[j][1]); }

  /** Shortest distances along the lines from where the wire is (Dijkstra). */
  private measure(): void {
    const n = this.pts.length;
    this.dist = new Float64Array(n).fill(Infinity);
    this.prev = new Int32Array(n).fill(-1);
    const heapD: number[] = [], heapI: number[] = [];
    const push = (d: number, i: number) => {
      let k = heapD.length;
      heapD.push(d); heapI.push(i);
      while (k > 0) {
        const up = (k - 1) >> 1;
        if (heapD[up] <= heapD[k]) break;
        [heapD[k], heapD[up]] = [heapD[up], heapD[k]];
        [heapI[k], heapI[up]] = [heapI[up], heapI[k]];
        k = up;
      }
    };
    const pop = (): [number, number] => {
      const top: [number, number] = [heapD[0], heapI[0]];
      const d = heapD.pop()!, i = heapI.pop()!;
      if (heapD.length) {
        heapD[0] = d; heapI[0] = i;
        let k = 0;
        for (;;) {
          const l = k * 2 + 1, r = l + 1;
          let m = k;
          if (l < heapD.length && heapD[l] < heapD[m]) m = l;
          if (r < heapD.length && heapD[r] < heapD[m]) m = r;
          if (m === k) break;
          [heapD[k], heapD[m]] = [heapD[m], heapD[k]];
          [heapI[k], heapI[m]] = [heapI[m], heapI[k]];
          k = m;
        }
      }
      return top;
    };
    this.dist[this.at] = 0;
    push(0, this.at);
    while (heapD.length) {
      const [d, i] = pop();
      if (d > this.dist[i]) continue;
      for (const j of this.next[i]) {
        const nd = d + this.far(i, j);
        if (nd < this.dist[j]) { this.dist[j] = nd; this.prev[j] = i; push(nd, j); }
      }
    }
  }

  /**
   * Every point of the lines, and more every `step` mm along the longer straight ones, with the distance along the lines
   * from where the wire is. With `since` (an earlier `size`), only the places on lines cut after that.
   */
  places(step: number, since = 0): Place[] {
    this.measure();
    const out: Place[] = [];
    for (let i = since; i < this.pts.length; i++) out.push({ p: this.pts[i], cost: this.dist[i], via: i, between: false });
    for (let i = since; i < this.pts.length; i++) {
      for (const j of this.next[i]) {
        const len = this.far(i, j);
        // Each line once: from its newer end, or the lower-numbered end when both are new.
        if ((j >= since && j < i) || len <= step) continue;
        const a = this.pts[i], b = this.pts[j];
        for (let t = step; t < len - 1e-6; t += step) {
          const viaA = this.dist[i] + t, viaB = this.dist[j] + len - t;
          out.push({ p: [a[0] + (b[0] - a[0]) * t / len, a[1] + (b[1] - a[1]) * t / len], cost: Math.min(viaA, viaB), via: viaA <= viaB ? i : j, between: true });
        }
      }
    }
    return out;
  }

  /** The points the wire passes on its way along the lines to a place (from the last call to `places`), ending there. */
  way(to: Place): Polygon {
    const out: Polygon = [];
    for (let k = to.via; k !== this.at && k >= 0; k = this.prev[k]) out.push(this.pts[k]);
    out.reverse();
    if (to.between) out.push(to.p);
    return out;
  }

  /** The shortest way along the lines back to the first point the wire cut from. */
  home(): Polygon {
    this.measure();
    return this.way({ p: this.pts[0], cost: this.dist[0], via: 0, between: false });
  }
}
