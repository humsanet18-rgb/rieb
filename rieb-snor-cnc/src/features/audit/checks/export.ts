import { tapOf } from '../../../app/actions';
import { toSVG } from '../../../engines/export/svg-export';
import { parseTap, toTAP } from '../../../engines/gcode-engine/tap';
import { bboxOf, segHitsRect } from '../../../engines/geometry-engine/geometry';
import { parseSvg } from '../../../engines/svg-parser/parse-svg';
import { checkDocument } from '../../../engines/vector-engine/checks';
import { walk } from '../../../engines/vector-engine/document';
import { checkTap } from '../../export/gcode-checks';
import { defaultProfile, sheetItems } from '../../nesting/model';
import { textStore } from '../../text/text-store';
import { activeLayout, activeProfile, projectStore } from '../../../stores/project-store';
import { uiStore } from '../../../stores/ui-store';
import { runStrokes, type StrokeResult } from '../../../workers/jobs';
import type { PlacedItem, Polygon } from '../../../types/geometry';
import type { Layout, MachineProfile, Project } from '../../../types/project';
import type { CheckDef } from '../types';
import { fail, manual, pass, plural, skip, warn } from './util';

const rect = (x: number, y: number, w: number, h: number): Polygon => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];

/** A known test piece: a 100 × 50 mm block with a 20 × 10 mm window, at 30, 40 mm on a 1000 × 480 mm sheet. */
const PIECE: PlacedItem = { outers: [rect(30, 40, 100, 50)], holes: [rect(70, 60, 20, 10)], area: 4800 };
const TEST_PROFILE: MachineProfile = { id: 'audit', name: 'Audit F500 S300', feed: 500, power: 300, m5: true, maxX: 1000, maxY: 480 };

/** The test piece's real cutting path and TAP text, written by the same code the export uses. */
function testTap(profile: MachineProfile) {
  const r = runStrokes({
    kind: 'strokes', cut: { order: 'shortest', returnHome: true }, sheets: [{ items: [PIECE], start: { x: 5, y: 5 } }],
    sheetW: 1000, sheetH: 480, zones: [], gap: 5, margin: 8, mode: 'auto', profile
  });
  const path = r.sheets[0].stroke.path;
  return { path, issues: r.issues, text: toTAP(path, { name: 'audit.tap', feed: profile.feed, power: profile.power, m5: profile.m5, date: '2026-01-01' }) };
}

const lines = (text: string) => text.split('\r\n');
const firstAndLast = (text: string) => { const l = lines(text).filter(x => x !== ''); return [...l.slice(0, 6), '…', ...l.slice(-4)]; };

type Job = { why: string } | { project: Project; layout: Layout; paths: StrokeResult; profile: MachineProfile };

/** What the open document has to export, or why there is nothing. */
function currentJob(): Job {
  const s = projectStore.get(), layout = activeLayout(s.project), ui = uiStore.get();
  if (!layout) return { why: 'The open document has no nesting layout yet, so there is no machine file to check.' };
  if (ui.toolpathBusy) return { why: 'The cutting path is being computed right now; run this check again in a moment.' };
  if (!ui.toolpaths || ui.toolpaths.sheets.length !== layout.sheets.length) return { why: 'The cutting path for this layout is not ready.' };
  return { project: s.project, layout, paths: ui.toolpaths, profile: activeProfile(s) };
}

export const exportChecks: CheckDef[] = [
  {
    id: 'export.svg', category: 'export', kind: 'auto', title: 'audit.c.svg', severity: 'high', component: 'src/engines/export/svg-export.ts',
    explain: 'Writes a known test piece (100 × 50 mm with a 20 × 10 mm window) as the sheet SVG the app exports, checks it is well-formed XML with a size in cm, and reads it back with the app’s own SVG reader: sizes must come back to the hundredth of a millimetre.',
    recommend: 'A size error here means exported SVGs open at the wrong size in CorelDRAW; check the cm conversion in toSVG.',
    run: async () => {
      const text = toSVG([PIECE], 1000, 480, null);
      const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
      const xmlError = doc.getElementsByTagName('parsererror').length > 0, root = doc.documentElement;
      const ev = [`width="${root.getAttribute('width')}" height="${root.getAttribute('height')}" viewBox="${root.getAttribute('viewBox')}"`, `Well-formed XML: ${xmlError ? 'no' : 'yes'}`];
      if (xmlError) return fail('The exported SVG is not well-formed XML.', ev);
      const back = parseSvg(text), sizes = back.shapes.map(p => bboxOf(p)).map(b => [b.x1 - b.x0, b.y1 - b.y0]).sort((a, b) => b[0] - a[0]);
      ev.push(`Read back: page ${back.page.w.toFixed(2)} × ${back.page.h.toFixed(2)} mm, ${plural(back.shapes.length, 'outline')}: ${sizes.map(([w, h]) => `${w.toFixed(3)} × ${h.toFixed(3)} mm`).join(', ')}`);
      const near = (a: number, b: number) => Math.abs(a - b) < 0.01;
      const ok = root.getAttribute('width') === '100cm' && near(back.page.w, 1000) && near(back.page.h, 480) && sizes.length === 2
        && near(sizes[0][0], 100) && near(sizes[0][1], 50) && near(sizes[1][0], 20) && near(sizes[1][1], 10);
      return ok ? pass('The exported SVG is valid, sized in cm, and reads back to the exact millimetre sizes.', ev) : fail('The exported SVG does not read back to the sizes written.', ev);
    }
  },
  {
    id: 'export.tap', category: 'export', kind: 'auto', title: 'audit.c.tap', severity: 'critical', component: 'src/engines/gcode-engine/tap.ts, src/workers/jobs.ts',
    explain: 'Builds the real cutting path for the test piece with the app’s path engine, writes it as a TAP file, and reads the file back with an independent parser: every move must match the path, the file must pass the same checks as the export window, and the path must stay on the sheet.',
    recommend: 'Do not cut with files from this build until fixed: the file on the machine would differ from the preview.',
    run: async () => {
      const { path, issues, text } = testTap(TEST_PROFILE), parsed = parseTap(text);
      const report = checkTap(text, { sheetW: 1000, sheetH: 480, maxX: 1000, maxY: 480, feed: 500, power: 300, m5: true, returnHome: true, blocking: issues.filter(i => i.severity === 'error').length });
      const same = parsed.moves.length === path.length && parsed.moves.every((m, i) => Math.abs(m[0] - path[i][0]) <= 0.006 && Math.abs(m[1] - path[i][1]) <= 0.006);
      const ev = [`Path: ${path.length} points; file: ${lines(text).length - 1} lines, ${parsed.moves.length} moves`, `Parser errors: ${parsed.errors.map(e => e.code).join(', ') || 'none'}`,
        `Moves match the path to 0.01 mm: ${same ? 'yes' : 'no'}`, ...report.checks.map(c => `${c.status === 'pass' || c.status === 'info' ? '✓' : c.status === 'warn' ? '!' : '✗'} ${c.id}${c.detail ? ` (${c.detail})` : ''}`),
        `Validation: ${issues.map(i => `${i.severity} ${i.code}`).join(', ') || 'no issues'}`];
      return parsed.errors.length || !same || !report.ok ? fail('The TAP file written for the test piece does not match its path or fails its checks.', ev) : pass('The TAP file matches the cutting path move for move and passes every export check.', ev);
    }
  },
  {
    id: 'export.mach3-modes', category: 'export', kind: 'auto', title: 'audit.c.modes', severity: 'critical', component: 'src/engines/gcode-engine/tap.ts (toTAP)',
    explain: 'Reads the TAP text the app writes and looks for the lines that put Mach3 in a known state: G21 (millimetres) and G90 (absolute moves) at the start, and a program end (M30 or M2). The app copies the FCNC layout, which has none of them, so the file relies on Mach3 already being in mm and absolute mode.',
    recommend: 'Add an optional start block (G21 G90 G94 G17) and end block (M5 M30) per machine profile, off for FCNC-identical output (roadmap 1.1). Until then, check Mach3 shows G21 and G90 before every run.',
    run: async () => {
      const { text } = testTap(TEST_PROFILE), body = lines(text);
      const has = (re: RegExp) => body.some(l => re.test(l.replace(/\(.*?\)/g, '')));
      const g21 = has(/\bG21\b/), g90 = has(/\bG90\b/), end = has(/\bM(30|0?2)\b/);
      const ev = [`G21 (mm): ${g21 ? 'present' : 'absent'}`, `G90 (absolute): ${g90 ? 'present' : 'absent'}`, `M30/M2 (program end): ${end ? 'present' : 'absent'}`, 'File as written:', ...firstAndLast(text)];
      const missing = [!g21 && 'G21', !g90 && 'G90', !end && 'M30'].filter(Boolean);
      return missing.length ? fail(`The TAP file does not set ${missing.join(', ')}: it relies on Mach3’s current modes.`, ev) : pass('The TAP file sets units, absolute mode and ends the program.', ev);
    }
  },
  {
    id: 'export.wire-off', category: 'export', kind: 'auto', title: 'audit.c.wireOff', severity: 'high', component: 'Machine profile (M5), src/features/nesting/model.ts',
    explain: 'Whether files written with the open document’s machine profile turn the wire heat off (M5) at the end. Without it the wire stays hot after the last move until someone stops it.',
    recommend: 'Tick “Turn the wire off at the end (M5)” in the Machine window, unless your Mach3 setup turns it off by itself, and note that in the profile.',
    run: async () => {
      const p = activeProfile(projectStore.get()), { text } = testTap(p);
      const ev = [`Profile: “${p.name}” F${p.feed} S${p.power}, M5 ${p.m5 ? 'on' : 'off'}`, 'End of a file written with it:', ...lines(text).filter(Boolean).slice(-3)];
      return parseTap(text).m5 ? pass(`“${p.name}” turns the wire off at the end of the file.`, ev) : fail(`Files written with “${p.name}” leave the wire heat on at the end (no M5).`, ev);
    }
  },
  {
    id: 'export.profile', category: 'export', kind: 'auto', title: 'audit.c.profile', severity: 'high', component: 'src/features/machine-settings, src/features/export/gcode-checks.ts',
    explain: 'Machine travel (max X and Y) lets every file be checked against the machine; without it, the travel check is skipped. A profile with the sample values that was never verified on the machine is also flagged.',
    recommend: 'Measure the machine travel and enter it in the Machine window, then run a dry run and mark the profile verified.',
    run: async () => {
      const p = activeProfile(projectStore.get()), d = defaultProfile();
      const sample = p.id === d.id && p.feed === d.feed && p.power === d.power && p.name === d.name;
      const ev = [`Profile: “${p.name}” (${p.id})`, `Travel: ${p.maxX ?? '?'} × ${p.maxY ?? '?'} mm`, `Verified on the machine: ${p.verifiedAt ?? 'no'}`, `Sample values unchanged: ${sample ? 'yes' : 'no'}`];
      if (p.maxX === null || p.maxY === null) return fail('Machine travel is not set, so files are not checked against the machine.', ev);
      if (sample || !p.verifiedAt) return warn(sample ? 'The profile still has the sample values.' : 'The profile was never marked verified on the machine.', ev);
      return pass(`“${p.name}” has its travel set and was verified on ${p.verifiedAt}.`, ev);
    }
  },
  {
    id: 'export.current-tap', category: 'export', kind: 'auto', title: 'audit.c.currentTap', severity: 'critical', component: 'src/app/actions.ts (tapOf), src/features/export/gcode-checks.ts',
    explain: 'Writes the TAP file of every sheet of the open document exactly as Export would, reads each one back and runs the export checks on the text itself: syntax, F and S, M5, sheet and machine bounds, and the path validation.',
    recommend: 'Open G-code and fix what the failing sheet reports before exporting.',
    run: async () => {
      const job = currentJob();
      if (!('layout' in job)) return skip(job.why);
      const { layout, paths, profile, project } = job, cut = project.settings.cut, ev: string[] = [];
      let bad = 0;
      paths.sheets.forEach((_, i) => {
        const file = tapOf(i);
        if (!file) { bad++; ev.push(`Sheet ${i + 1}: no file`); return; }
        const blocking = paths.issues.filter(x => (x.sheet === i || x.sheet < 0) && x.severity === 'error').length;
        const r = checkTap(file.text, { sheetW: layout.sheetW, sheetH: layout.sheetH, maxX: profile.maxX, maxY: profile.maxY, feed: profile.feed, power: profile.power, m5: profile.m5, returnHome: cut.order === 'shortest' || cut.returnHome, blocking });
        if (!r.ok) bad++;
        const problems = r.checks.filter(c => c.status === 'fail' || c.status === 'warn').map(c => `${c.status} ${c.id}${c.detail ? ` (${c.detail})` : ''}`);
        ev.push(`${r.ok ? '✓' : '✗'} ${file.name}: ${r.lines} lines, ${r.moves} moves${problems.length ? ` — ${problems.join(', ')}` : ''}`);
      });
      const errors = paths.issues.filter(x => x.severity === 'error');
      if (errors.length) ev.push(`Path validation errors: ${errors.map(e => e.code).join(', ')}`);
      return bad ? fail(`${plural(bad, 'sheet')} of ${paths.sheets.length} would fail the export checks.`, ev) : pass(`All ${plural(paths.sheets.length, 'TAP file')} of this document pass the export checks.`, ev);
    }
  },
  {
    id: 'export.entry', category: 'export', kind: 'auto', title: 'audit.c.entry', severity: 'critical', component: 'src/engines/gcode-engine/tap.ts, src/engines/toolpath-engine/validate.ts',
    explain: 'The first line of a TAP file is a cutting move (G1) from wherever the head is. Assuming the head starts at the sheet’s 0, 0 (the app does not record machine zero), this checks whether that first move crosses a clamp corner.',
    recommend: 'Move the start point or the clamp corners so the line from 0, 0 to the start does not cross a clamp, or jog the head to the start before running. Roadmap 1.2 adds the machine zero to the profile and validates this move.',
    run: async () => {
      const job = currentJob();
      if (!('layout' in job)) return skip(job.why);
      const { layout, paths } = job, ev: string[] = [];
      let hits = 0;
      paths.sheets.forEach((s, i) => {
        const first = s.stroke.path[0];
        if (!first) return;
        const crossed = layout.zones.filter(z => segHitsRect([0, 0], first, z));
        if (crossed.length) hits++;
        ev.push(`${crossed.length ? '✗' : '✓'} Sheet ${i + 1}: first move G1 X${first[0].toFixed(2)} Y${first[1].toFixed(2)} from 0, 0${crossed.length ? ` crosses ${plural(crossed.length, 'clamp zone')}` : ''}`);
      });
      ev.push(`Clamp zones: ${layout.zones.map(z => `${z.x},${z.y} ${z.w}×${z.h}`).join('; ') || 'none'}`);
      return hits ? fail(`On ${plural(hits, 'sheet')} the first move from 0, 0 crosses a clamp zone.`, ev) : pass('No first move crosses a clamp zone (assuming the head starts at 0, 0).', ev);
    }
  },
  {
    id: 'export.current-svg', category: 'export', kind: 'auto', title: 'audit.c.currentSvg', severity: 'medium', component: 'src/engines/export/svg-export.ts',
    explain: 'Writes the SVG of every sheet of the open document as Export would and reads each back: the page must be the sheet size and every piece outline must come back.',
    recommend: 'If outlines are lost, export the sheet and open it in CorelDRAW to see what differs; report the file.',
    run: async () => {
      const s = projectStore.get(), layout = activeLayout(s.project);
      if (!layout) return skip('The open document has no nesting layout yet.');
      const ev: string[] = [];
      let bad = 0;
      layout.sheets.forEach((sheet, i) => {
        const items = sheetItems(sheet, s.project.designs), box = 'box' in sheet.start ? sheet.start.box : null;
        const want = items.reduce((n, it) => n + it.outers.length + it.holes.length, 0);
        const back = parseSvg(toSVG(items, layout.sheetW, layout.sheetH, box));
        const ok = Math.abs(back.page.w - layout.sheetW) < 0.01 && Math.abs(back.page.h - layout.sheetH) < 0.01 && back.shapes.length === want;
        if (!ok) bad++;
        ev.push(`${ok ? '✓' : '✗'} Sheet ${i + 1}: page ${back.page.w.toFixed(1)} × ${back.page.h.toFixed(1)} mm, ${back.shapes.length} of ${want} outlines read back`);
      });
      return bad ? fail(`${plural(bad, 'sheet SVG')} did not read back intact.`, ev) : pass(`All ${plural(layout.sheets.length, 'sheet SVG')} read back with the right size and every outline.`, ev);
    }
  },
  {
    id: 'export.geometry', category: 'export', kind: 'auto', title: 'audit.c.geometry', severity: 'medium', component: 'src/engines/vector-engine/checks.ts (Check before cutting)',
    explain: 'The same check as CNC → Check before cutting, on the open document’s page: open outlines (not cut), specks and outlines drawn twice (cut twice), and separate objects that overlap (they would cut into each other).',
    recommend: 'Open CNC → Check before cutting and use Close, Clean or Join on the objects listed.',
    run: async () => {
      const doc = projectStore.get().project.document;
      if (!doc || !doc.layers.some(l => l.items.length)) return skip('The open document has nothing on its page.');
      const r = checkDocument(doc);
      const ev = [`Objects checked: ${r.items}`, `Open outlines: ${r.open.length}`, `Specks: ${r.tiny.length}`, `Drawn twice: ${r.duplicate.length}`, `Overlapping groups: ${r.overlap.length}`];
      if (r.open.length || r.duplicate.length || r.overlap.length) return fail('The page has outlines that would be cut wrongly.', ev);
      if (r.tiny.length) return warn('The page has specks smaller than the clean-up limit.', ev);
      return pass(`All ${plural(r.items, 'object')} on the page are closed, single and separate.`, ev);
    }
  },
  {
    id: 'export.fonts', category: 'export', kind: 'auto', title: 'audit.c.fonts', severity: 'medium', component: 'src/features/design/text-tool.ts, src/features/text/render.ts',
    explain: 'Text on the page keeps the font it was made with, so it can be edited again. A font that is not available now (an uploaded file from another session, or a font installed on another computer) cannot be used to edit that text.',
    recommend: 'Upload the font again (Text → Fonts) before using Edit text on those objects; otherwise the edit uses a different font.',
    run: async () => {
      const doc = projectStore.get().project.document, fonts = new Set(textStore.get().fonts.map(f => f.id));
      if (!doc) return skip('The open document has no page.');
      const used = new Map<string, number[]>();
      for (const layer of doc.layers) for (const { item } of walk(layer.items)) {
        const src = item.type === 'path' ? item.text : undefined;
        if (src) used.set(src.font, [...(used.get(src.font) ?? []), src.refHeight]);
      }
      if (!used.size) return skip('No text objects on the page.');
      const ev = [...used].map(([id, hs]) => `${fonts.has(id) ? '✓' : '✗'} ${textStore.get().fonts.find(f => f.id === id)?.label ?? id}: ${plural(hs.length, 'text object')}, ${[...new Set(hs)].map(h => `${h} mm`).join(', ')}`);
      const missing = [...used.keys()].filter(id => !fonts.has(id));
      return missing.length ? warn(`${plural(missing.length, 'font')} used on the page ${missing.length === 1 ? 'is' : 'are'} not available now.`, ev) : pass(`${plural(used.size, 'font')} used on the page, all available.`, ev);
    }
  },
  {
    id: 'export.machine-run', category: 'export', kind: 'manual', title: 'audit.c.machineRun', severity: 'critical', component: 'Mach3 and the hot-wire machine',
    explain: 'No browser check can prove what the machine does. A generated file has to be run on the real machine: in Mach3 with the wire cold, then on scrap foam, before production.',
    recommend: 'In Mach3: load the TAP, check the toolpath display and that G21/G90 are active, dry-run with the wire cold, cut a test letter in scrap foam and measure it. Record the date in the machine profile (verified).',
    run: async () => {
      const p = activeProfile(projectStore.get());
      return manual(p.verifiedAt ? `The profile “${p.name}” was marked verified on ${p.verifiedAt}; repeat after any change.` : 'Not done: no machine profile has been verified on the machine.');
    }
  },
  {
    id: 'export.coreldraw', category: 'export', kind: 'manual', title: 'audit.c.corel', severity: 'medium', component: 'CorelDRAW',
    explain: 'The exported SVG is written in CorelDRAW’s own style (cm, Layer 1). Only CorelDRAW itself can confirm it opens at the right size there.',
    recommend: 'Export one sheet SVG, open it in CorelDRAW, check the page is the sheet size in cm and that a letter measures what the app shows.',
    run: async () => manual('Needs a person with CorelDRAW; the automatic SVG checks above only use this app’s reader.')
  }
];
