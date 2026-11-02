// Compares the importer and stroke builder with what FCNC produced from the same SVG files.
const fs = require('fs'), E = require('./engine.js');
const dir = 'C:/Users/Le221/Documents/Ba+1 ';
for (const n of ['01', '02', '03', '04']) {
  const svg = E.parseSVG(fs.readFileSync(dir + n + '.svg', 'utf8'));
  const { parts, tiny, dupes, overlaps } = E.buildParts(svg.shapes);
  const contours = parts.reduce((s, p) => s + p.outers.length + p.holes.length, 0);
  const areaSum = parts.reduce((s, p) => s + p.area, 0);
  console.log(`\n${n}: page ${svg.page.w}x${svg.page.h} shapes ${svg.shapes.length} markers ${svg.markers.length} open ${svg.open} -> parts ${parts.length} contours ${contours} holes ${parts.reduce((s, p) => s + p.holes.length, 0)} tiny ${tiny} dupes ${dupes} overlaps ${overlaps} area ${(areaSum / 1e4).toFixed(0)}cm2`);
  console.log('  multi-outer parts:', parts.filter(p => p.outers.length > 1).length, 'markers', svg.markers.map(m => E.bboxOf(m)).map(b => [b.x0, b.y0, b.x1, b.y1].map(v => v.toFixed(2)).join(',')).join(' | '));

  const tap = fs.readFileSync(dir + n + '.tap', 'latin1').split(/\r?\n/).map(l => /^N\d+\s+G1\s+X(-?[\d.]+)\s+Y(-?[\d.]+)/.exec(l)).filter(Boolean).map(m => [+m[1], +m[2]]);
  // every FCNC vertex should lie on one of our contours (Y not flipped), except bridges
  const all = [];
  for (const p of parts) for (const c of p.outers.concat(p.holes)) all.push(...c);
  for (const m of svg.markers) all.push(...m);
  const G = new Map(), cs = 5, key = (x, y) => Math.floor(x / cs) + ',' + Math.floor(y / cs);
  const dens = [];
  const addSeg = (a, b) => { const d = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(1, Math.ceil(d / 0.5)); for (let i = 0; i < k; i++) dens.push([a[0] + (b[0] - a[0]) * i / k, a[1] + (b[1] - a[1]) * i / k]); };
  for (const p of parts) for (const c of p.outers.concat(p.holes)) c.forEach((q, i) => addSeg(q, c[(i + 1) % c.length]));
  for (const c of svg.markers) c.forEach((q, i) => addSeg(q, c[(i + 1) % c.length]));
  for (const q of dens) { const k = key(q[0], q[1]); if (!G.has(k)) G.set(k, []); G.get(k).push(q); }
  const distTo = q => { let b = 1e9; const cx = Math.floor(q[0] / cs), cy = Math.floor(q[1] / cs); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const r of G.get((cx + i) + ',' + (cy + j)) || []) { const d = Math.hypot(q[0] - r[0], q[1] - r[1]); if (d < b) b = d; } return b; };
  const ds = tap.map(distTo).sort((a, b) => a - b);
  console.log('  FCNC vertices vs our contours: median', ds[ds.length >> 1].toFixed(3), 'p99', ds[Math.floor(ds.length * .99)].toFixed(3), 'on-contour(<0.6mm)', (ds.filter(d => d < 0.6).length / ds.length * 100).toFixed(1) + '%', 'count', ds.length);

  const box = svg.markers.length ? (b => ({ x: b.x0, y: b.y0, w: b.x1 - b.x0, h: b.y1 - b.y0 }))(E.bboxOf(svg.markers[0])) : null;
  const t0 = Date.now();
  const st = E.buildStroke(parts, { box });
  const lenF = E.pathLength(tap);
  console.log('  stroke: pts', st.path.length, 'len', E.pathLength(st.path).toFixed(0), 'FCNC len', lenF.toFixed(0), 'bridges', st.bridges.length, 'unlinked', st.unlinked, Date.now() - t0, 'ms');
}
