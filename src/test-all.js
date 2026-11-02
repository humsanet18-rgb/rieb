// Edge cases for the importer, nesting and path. Exits non-zero on any failure.
const fs = require('fs'), E = require('./engine.js');
let fails = 0;
const ok = (c, msg, x = '') => { console.log((c ? 'ok   ' : 'FAIL ') + msg, x); if (!c) fails++; };
const area = ps => ps.reduce((s, p) => s + Math.abs(E.polyArea(p)), 0);
const near = (a, b, t) => Math.abs(a - b) <= t;
const wrap = (body, w = '100cm', h = '48cm', vb = '0 0 100 48') => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${vb}">${body}</svg>`;
const sq = (x, y, w) => [[x, y], [x + w, y], [x + w, y + w], [x, y + w]];
const box = (w, h) => ({ outers: [[[0, 0], [w, 0], [w, h], [0, h]]], holes: [], area: w * h, bbox: { x0: 0, y0: 0, x1: w, y1: h } });
(async () => {
  let s = E.parseSVG(wrap('<rect x="1" y="2" width="3" height="4"/>'));
  ok(near(area(s.shapes), 30 * 40, .01) && s.markers.length == 0, 'filled rect cm');
  s = E.parseSVG(wrap('<rect x="1" y="2" width="3" height="4" fill="none"/>')); ok(s.markers.length == 1, 'unfilled rect is start marker');
  s = E.parseSVG(wrap('<rect width="30" height="40" style="fill:none"/>')); ok(s.shapes.length == 1 && !s.markers.length, 'big unfilled rect is a shape');
  s = E.parseSVG(wrap('<rect width="100" height="48"/><circle cx="10" cy="10" r="2"/>')); ok(s.frames == 1 && s.shapes.length == 1, 'page frame dropped');
  s = E.parseSVG(wrap('<rect width="100" height="48"/>')); ok(s.shapes.length == 1, 'a lone page-size rect stays');
  s = E.parseSVG(wrap('<circle cx="10" cy="10" r="2"/>')); ok(near(area(s.shapes), Math.PI * 400, 3), 'circle', area(s.shapes));
  s = E.parseSVG(wrap('<ellipse cx="10" cy="10" rx="2" ry="1"/>')); ok(near(area(s.shapes), Math.PI * 200, 3), 'ellipse');
  s = E.parseSVG(wrap('<polygon points="0,0 10,0 10,10"/>')); ok(near(area(s.shapes), 5000, 1), 'polygon');
  s = E.parseSVG(wrap('<g transform="translate(10 0)"><g transform="scale(2)"><rect x="1" y="1" width="1" height="1"/></g></g>'));
  let b = E.bboxOf(s.shapes[0]); ok(near(b.x0, 120, .01) && near(b.x1, 140, .01) && near(b.y0, 20, .01), 'nested transforms');
  s = E.parseSVG(wrap('<rect x="-1" y="-1" width="2" height="2" transform="rotate(45)"/>')); b = E.bboxOf(s.shapes[0]); ok(near(b.x1, 14.14, .02), 'rotate');
  s = E.parseSVG(wrap('<rect transform="matrix(2 0 0 2 1 1)" width="1" height="1"/>')); b = E.bboxOf(s.shapes[0]); ok(near(b.x0, 10, .01) && near(b.x1, 30, .01), 'matrix');
  s = E.parseSVG(wrap('<rect width="10" height="10"/>', '1000mm', '480mm', '0 0 1000 480')); b = E.bboxOf(s.shapes[0]); ok(near(b.x1, 10, .01) && s.page.w == 1000, 'mm viewBox');
  s = E.parseSVG(wrap('<rect x="10" y="20" width="10" height="10"/>', '1000mm', '480mm', '10 20 1000 480')); b = E.bboxOf(s.shapes[0]); ok(near(b.x0, 0, .01) && near(b.y0, 0, .01), 'viewBox origin');
  s = E.parseSVG('<svg width="96" height="96"><rect width="96" height="96"/></svg>'); ok(near(s.page.w, 25.4, .01), 'px without viewBox');
  s = E.parseSVG('\ufeff<?xml version="1.0"?><svg viewBox="0 0 100 100"><path d="M0 0H10V10H0Z"/></svg>'); ok(s.shapes.length == 1, 'BOM, no size');
  s = E.parseSVG(wrap('<defs><path d="M0 0h1v1z"/></defs><clipPath id="c"><rect width="1" height="1"/></clipPath><path d="M0 0h1v1h-1z"/>')); ok(s.shapes.length == 1, 'defs and clipPath skipped');
  s = E.parseSVG(wrap('<!-- <path d="M0 0h1v1z"/> --><path d="M0 0h1v1h-1z"/>')); ok(s.shapes.length == 1, 'comment skipped');
  s = E.parseSVG(wrap('<text x="1" y="1">ក</text><image href="a.png"/><use href="#x"/>')); ok(s.textCount == 1 && s.imageCount == 1 && s.useCount == 1, 'text/image/use reported');
  s = E.parseSVG(wrap('<style>.a{fill:none}</style><rect class="a b" width="1" height="1"/>')); ok(s.markers.length == 1, 'css class fill');
  s = E.parseSVG(wrap('<path d="M0 0 1e0 0 1,1.0e0 0 1z"/>')); ok(s.shapes[0].length == 4 && near(area(s.shapes), 50 * 2, 1), 'exponents and implicit lineto', area(s.shapes));
  s = E.parseSVG(wrap('<path d="m1 1 1 0 0 1-1 0zm2 2h1v1h-1z"/>')); ok(s.shapes.length == 2, 'relative after z'); b = E.bboxOf(s.shapes[1]); ok(near(b.x0, 30, .01), 'zm relative start');
  s = E.parseSVG(wrap('<path d="M0 0C1 0 2 1 2 2S1 4 0 4Q-1 2 0 0z"/>')); ok(s.shapes.length == 1 && s.shapes[0].length > 8, 'C S Q');
  s = E.parseSVG(wrap('<path d="M10 0A10 10 0 1 1 -10 0A10 10 0 1 1 10 0z"/>')); ok(near(area(s.shapes), Math.PI * 1e4, 200), 'arc area', area(s.shapes));
  s = E.parseSVG(wrap('<path d="M0 0h1v1"/>')); ok(s.open == 1, 'open path counted');

  let g = E.buildParts([sq(0, 0, 100), sq(10, 10, 80), sq(30, 30, 20), sq(35, 35, 10)]);
  ok(g.parts.length == 2 && g.parts.every(p => p.holes.length == 1), 'ring with island: 2 parts, each with a hole');
  g = E.buildParts([sq(0, 0, 50), sq(10, 10, 10), sq(0, 0, 50)]); ok(g.dupes == 1 && g.parts.length == 1, 'duplicate removed');
  g = E.buildParts([sq(0, 0, 50), sq(30, 30, 50)]); ok(g.overlaps >= 1 && g.parts.length == 1 && g.parts[0].outers.length == 2, 'overlap kept as one piece');
  g = E.buildParts([sq(0, 0, 50), sq(60, 0, 50)]); ok(g.parts.length == 2 && !g.overlaps, 'apart stay apart');
  g = E.buildParts([sq(0, 0, .5)]); ok(g.tiny == 1 && !g.parts.length, 'tiny dropped');

  // Island in a hole, positions kept: the wire must reach it through the hole, not across the ring.
  g = E.buildParts([sq(0, 0, 100), sq(10, 10, 80), sq(30, 30, 20)]);
  const st = E.buildStroke(g.parts, { x: -20, y: -20 }); ok(!st.unlinked && st.bridges.length == 3, 'island linked', st.bridges.length);
  const lens = st.bridges.map(([a, c]) => Math.hypot(a[0] - c[0], a[1] - c[1]));
  ok(lens.filter(l => l > 10.01 && l < 28).length <= 2 && Math.max(...lens) < 30, 'no bridge across the ring', lens.map(l => l.toFixed(1)).join(' '));

  const t = E.toTAP([[1000.5, -100.25], [1, 2]], { name: 'a(b)ក.tap', feed: 500, power: 300, m5: true, date: 'x' }).split('\r\n');
  ok(t[0] == "('ab.tap'. 9 lines of G-Code created on x by FoamNest.)", 'header', t[0]);
  ok(t[5] == 'N00020 G1 X1000.50 Y-100.25 ', 'wide value keeps a space', t[5]);
  ok(t[6] == 'N00030 G1 X1.00   Y2.00 ', 'column', t[6]);
  ok(t[7] == 'N00040 M5' && t[9] == '(EOF)', 'M5 and EOF');
  ok(E.toTAP([[0, 0]], { feed: 1, power: 1, name: 'a' }).indexOf('M5') < 0, 'no M5 by default');

  const load = n => E.buildParts(E.parseSVG(fs.readFileSync('C:/Users/Le221/Documents/Ba+1 ' + n + '.svg', 'utf8')).shapes).parts;
  const all = [...load('01'), ...load('02'), ...load('03'), ...load('04')];
  let r = await E.nest([box(980, 461)], { seconds: .1, margin: 8, gap: 5 }); ok(r.sheets.length == 1 && !r.unplaced.length, 'near-sheet-size part fits');
  r = await E.nest([box(470, 980)], { seconds: .1, margin: 0 }); ok(r.sheets.length == 1, 'tall part fits by rotating');
  r = await E.nest([box(470, 980)], { seconds: .1, margin: 0, angles: [0] }); ok(r.unplaced.length == 1 && !r.sheets.length, 'tall part refused without rotation');
  r = await E.nest(all.slice(0, 12), { sheetW: 600, sheetH: 400, seconds: .5 }); ok(r.sheets.flat().length == 12, 'other sheet size', r.sheets.length + ' sheets');
  r = await E.nest(all.slice(0, 12), { sheetW: 2000, sheetH: 1000, seconds: .5 }); ok(r.sheets.flat().length == 12 && r.sheets.length == 1, 'big sheet');

  // keep-out corners
  const W = 1000, H = 480, zones = [{ x: 0, y: 430, w: 50, h: 50 }, { x: 950, y: 430, w: 50, h: 50 }];
  ok(E.segHitsRect([0, 0], [10, 10], { x: 4, y: 4, w: 1, h: 1 }) && !E.segHitsRect([0, 0], [10, 0], { x: 4, y: 4, w: 1, h: 1 }) && E.segHitsRect([5, 5], [5, 5], { x: 4, y: 4, w: 2, h: 2 }), 'segment against rectangle');
  r = await E.nest(all, { seconds: 2, zones, startBox: { x: 1.5, y: 1, w: 15, h: 18 } });
  let pathHits = 0, letterHits = 0, minClear = 1e9, count = 0;
  for (const items of r.sheets) {
    count += items.length;
    const st2 = E.buildStroke(items, { box: { x: 1.5, y: 1, w: 15, h: 18 } }, zones);
    ok(!st2.unlinked, 'sheet fully linked with corners kept');
    for (let i = 1; i < st2.path.length; i++) if (zones.some(z => E.segHitsRect(st2.path[i - 1], st2.path[i], z))) pathHits++;
    for (const it of items) for (const c of it.outers) for (const q of c) {
      if (zones.some(z => q[0] >= z.x && q[0] <= z.x + z.w && q[1] >= z.y && q[1] <= z.y + z.h)) letterHits++;
      for (const z of zones) minClear = Math.min(minClear, Math.hypot(Math.max(z.x - q[0], 0, q[0] - z.x - z.w), Math.max(z.y - q[1], 0, q[1] - z.y - z.h)));
    }
  }
  ok(count == 111 && !r.unplaced.length, 'all letters still placed with corners kept', r.sheets.length + ' sheets');
  ok(!pathHits && !letterHits, 'wire and letters stay out of the corners', `path ${pathHits}, letters ${letterHits}, closest ${minClear.toFixed(1)} mm`);
  // 15 cm corner on the left, 5 cm on the right
  const corners15 = [{ x: 0, y: 430, w: 150, h: 50 }, zones[1]];
  r = await E.nest(all, { seconds: 2, zones: corners15, startBox: { x: 1.5, y: 1, w: 15, h: 18 } });
  let placed = 0, hitsWide = 0, inWide = 0, nearLeft = 0;
  for (const items of r.sheets) {
    placed += items.length;
    for (const it of items) for (const c of it.outers) for (const q of c) {
      if (corners15.some(z => q[0] >= z.x && q[0] <= z.x + z.w && q[1] >= z.y && q[1] <= z.y + z.h)) inWide++;
      if (q[0] < 150) nearLeft++;
    }
    const st2 = E.buildStroke(items, { box: { x: 1.5, y: 1, w: 15, h: 18 } }, corners15);
    for (let i = 1; i < st2.path.length; i++) if (corners15.some(z => E.segHitsRect(st2.path[i - 1], st2.path[i], z))) hitsWide++;
  }
  ok(placed == 111 && !r.unplaced.length && !inWide && !hitsWide, '15 cm corner stays clear', `${r.sheets.length} sheets`);
  ok(nearLeft > 0, 'the rest of the left side is used');
  // a small job fills rows across the width, so the rest stays one wide strip
  r = await E.nest(all.slice(0, 10), { seconds: 1, zones: corners15, startBox: { x: 1.5, y: 1, w: 15, h: 18 } });
  const pts = r.sheets[0].flatMap(it => it.outers.flat()), bb = E.bboxOf(pts);
  ok(r.sheets.length == 1 && bb.x1 > 800 && bb.y1 < 330, 'rows across the width', `reaches X ${bb.x1.toFixed(0)}, Y ${bb.y1.toFixed(0)}`);

  // the same job filled by columns leaves the strip on the right instead
  r = await E.nest(all.slice(0, 10), { seconds: 1, zones: corners15, fill: 'columns', startBox: { x: 1.5, y: 1, w: 15, h: 18 } });
  const colPts = r.sheets[0].flatMap(it => it.outers.flat()), cb = E.bboxOf(colPts);
  ok(r.sheets.length == 1 && r.sheets[0].length == 10 && cb.y1 > 400 && cb.x1 < 600, 'columns down the height', `reaches X ${cb.x1.toFixed(0)}, Y ${cb.y1.toFixed(0)}`);
  ok(!colPts.some(q => corners15.some(z => q[0] >= z.x && q[0] <= z.x + z.w && q[1] >= z.y && q[1] <= z.y + z.h)), 'columns keep the corners clear');

  // the shortest link would cut the corner, so another link must be chosen
  const zone = [{ x: 0, y: 430, w: 50, h: 50 }];
  const A = { outers: [[[0, 380], [30, 380], [30, 425], [0, 425]]], holes: [] }, B = { outers: [[[58, 470], [100, 470], [100, 390], [92, 390]]], holes: [] };
  const direct = E.buildStroke([A, B], { x: 0, y: 300 });
  const around = E.buildStroke([A, B], { x: 0, y: 300 }, zone);
  const hit = st3 => st3.bridges.some(([p, q]) => E.segHitsRect(p, q, zone[0]));
  ok(hit(direct) && !hit(around) && !around.unlinked, 'link moved off the corner');

  const many = []; for (let i = 0; i < 5; i++) many.push(...all);
  const t0 = Date.now(); let maxBlock = 0, last = Date.now();
  r = await E.nest(many, { seconds: 3, angles: [0, 45, 90, 135, 180, 225, 270, 315], startBox: { x: 1.5, y: 1, w: 15, h: 18 } }, async () => {
    maxBlock = Math.max(maxBlock, Date.now() - last); await new Promise(x => setTimeout(x)); last = Date.now();
  });
  ok(r.sheets.flat().length == 555 && !r.unplaced.length, '555 parts at 45 degrees', `${r.sheets.length} sheets, ${(Date.now() - t0) / 1000}s, longest freeze ${maxBlock}ms, passes ${r.passes}`);
  console.log(fails ? `\n${fails} FAILED` : '\nall passed');
  process.exit(fails ? 1 : 0);
})();
