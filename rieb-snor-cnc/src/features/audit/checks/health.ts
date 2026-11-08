import { translationProblems } from '../../../app/i18n';
import { COMMANDS, MENUS } from '../../design/commands';
import { startJob } from '../../../services/engine-client';
import { uiStore } from '../../../stores/ui-store';
import { harfbuzz } from '../../text/outline-fonts';
import { lastCrash, pageLoadedAt, runtimeEntries, runtimeLogInstalled, startupRecord, type LogEntry } from '../runtime-log';
import type { CheckDef } from '../types';
import { appElements, appUrl, describe, fail, fetchStatus, pass, plural, skip, time, warn } from './util';

const line = (e: LogEntry) => `${time(e.at)} · ${e.message}${e.source ? ` (${e.source})` : ''}`;
const DAY = 86_400_000;

export const healthChecks: CheckDef[] = [
  {
    id: 'health.runtime-errors', category: 'health', kind: 'auto', title: 'audit.c.runtimeErrors', severity: 'high', component: 'Whole app (window error events)',
    explain: 'Uncaught JavaScript errors and promise rejections nobody handled since this page was loaded. Each one is a place where the app stopped doing what it was asked.',
    recommend: 'Read the messages below, reproduce the step that caused them and fix the code path; reload the page to start counting again.',
    run: async () => {
      if (!runtimeLogInstalled()) return skip('The error log is not running in this page, so nothing can be said.');
      const list = runtimeEntries().filter(e => e.kind === 'error' || e.kind === 'rejection');
      return list.length
        ? fail(`${plural(list.length, 'uncaught error')} since the page loaded (${time(pageLoadedAt())}).`, list.map(line))
        : pass(`No uncaught errors or unhandled rejections since the page loaded (${time(pageLoadedAt())}).`);
    }
  },
  {
    id: 'health.react-errors', category: 'health', kind: 'auto', title: 'audit.c.reactErrors', severity: 'critical', component: 'src/app/ErrorBoundary.tsx',
    explain: 'Errors inside React components replace the whole app with the crash screen. The error boundary records them, and the last one is remembered in this browser so it can be reported after a reload.',
    recommend: 'Fix the component named in the evidence. A crash screen means the operator lost the screen they were working on.',
    run: async () => {
      const now = runtimeEntries().filter(e => e.kind === 'react');
      if (now.length) return fail(`${plural(now.length, 'component crash', 'component crashes')} in this session.`, now.map(line));
      const last = lastCrash();
      if (last && Date.now() - Date.parse(last.at) < 7 * DAY) return warn(`No crash in this session, but the app crashed on ${time(last.at)}.`, [last.message]);
      return pass(last ? `No crash in the last 7 days (last one ${time(last.at)}).` : 'No component crash recorded in this browser.');
    }
  },
  {
    id: 'health.console', category: 'health', kind: 'auto', title: 'audit.c.console', severity: 'medium', component: 'Whole app (console)',
    explain: 'console.error and console.warn calls since the page loaded, from the app or the libraries it uses.',
    recommend: 'Errors usually point at a real fault; warnings at something deprecated or misused. Clear them so real problems stand out.',
    run: async () => {
      if (!runtimeLogInstalled()) return skip('The console is not being watched in this page.');
      const errors = runtimeEntries().filter(e => e.kind === 'console-error'), warns = runtimeEntries().filter(e => e.kind === 'console-warn');
      if (errors.length) return fail(`${plural(errors.length, 'console error')} and ${plural(warns.length, 'warning')} since the page loaded.`, [...errors, ...warns].map(line));
      if (warns.length) return warn(`${plural(warns.length, 'console warning')} since the page loaded, no errors.`, warns.map(line));
      return pass('No console errors or warnings since the page loaded.');
    }
  },
  {
    id: 'health.startup', category: 'health', kind: 'auto', title: 'audit.c.startup', severity: 'high', component: 'src/app/main.tsx (restore)',
    explain: 'At start the app reads the machine profiles and reopens the last document from this browser’s storage.',
    recommend: 'If storage was unavailable, the browser is blocking it (private window, disabled site data): nothing is being saved. If the last document could not be read, open it from File → Open to see why, and keep a backup.',
    run: async () => {
      const s = startupRecord();
      if (!s) return skip('Startup was not recorded in this page.');
      const ev = [`Started ${time(s.at)} in ${s.ms} ms`, `Storage: ${s.storage}`, `Last document reopened: ${s.restored ? 'yes' : 'no'}`];
      if (s.storage === 'blocked') return fail('At startup another tab, still on an older version of the app, held the storage open: nothing could be loaded and saving waits until that tab is closed.', ev);
      if (s.storage === 'unavailable') return fail('Storage was unavailable at startup: nothing could be loaded and saving does not work.', ev);
      if (s.unreadable) return warn(`The last document was found but could not be read (${s.unreadable}); a new document was started instead.`, ev);
      return pass(`Started in ${s.ms} ms with storage working${s.restored ? ' and the last document reopened' : ''}.`, ev);
    }
  },
  {
    id: 'health.browser', category: 'health', kind: 'auto', title: 'audit.c.browser', severity: 'critical', component: 'Browser',
    explain: 'The browser features the app needs: IndexedDB (saving), Web Workers (nesting and paths), WebAssembly (Khmer shaping), canvas, file downloads. Optional ones add offline use, tab warnings and installed fonts.',
    recommend: 'Use a current Chrome, Edge, Firefox or Safari. Without a required feature that part of the app does not work.',
    run: async () => {
      const canvas = (() => { try { return !!document.createElement('canvas').getContext('2d'); } catch { return false; } })();
      const required: [string, boolean][] = [
        ['IndexedDB', typeof indexedDB !== 'undefined'], ['Web Worker', typeof Worker !== 'undefined'], ['WebAssembly', typeof WebAssembly !== 'undefined'],
        ['Canvas 2D', canvas], ['Blob downloads', typeof Blob !== 'undefined' && typeof URL.createObjectURL === 'function'],
        ['structuredClone', typeof structuredClone === 'function'], ['TextEncoder', typeof TextEncoder !== 'undefined'], ['fetch', typeof fetch === 'function']
      ];
      const optional: [string, boolean][] = [
        ['Service worker (offline)', 'serviceWorker' in navigator], ['BroadcastChannel (tab warnings)', typeof BroadcastChannel !== 'undefined'],
        ['Persistent storage request', !!navigator.storage?.persist], ['Local Font Access (installed fonts)', 'queryLocalFonts' in window]
      ];
      const ev = [...required.map(([n, ok]) => `${ok ? '✓' : '✗'} ${n} (required)`), ...optional.map(([n, ok]) => `${ok ? '✓' : '–'} ${n} (optional)`)];
      const missing = required.filter(([, ok]) => !ok).map(([n]) => n), optMissing = optional.filter(([, ok]) => !ok).map(([n]) => n);
      if (missing.length) return fail(`Missing required features: ${missing.join(', ')}.`, ev);
      if (optMissing.length) return warn(`All required features present; optional missing: ${optMissing.join(', ')}.`, ev, 'Optional features only add conveniences; the app works without them.');
      return pass('Every required and optional browser feature is present.', ev);
    }
  },
  {
    id: 'health.worker', category: 'health', kind: 'auto', title: 'audit.c.worker', severity: 'critical', component: 'src/workers/engine.worker.ts',
    explain: 'Nesting, pieces and cutting paths are computed in a Web Worker. This starts a real worker job (building one 100 × 50 mm piece with a hole) and checks the answer.',
    recommend: 'If the worker cannot start, check that the deployment serves the worker script (assets/engine.worker-*.js) and that the Content-Security-Policy allows worker-src \'self\'.',
    timeout: 20000,
    run: async () => {
      if (typeof Worker === 'undefined') return fail('This browser has no Web Workers.');
      const square = (x: number, y: number, w: number, h: number): [number, number][] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
      const t0 = performance.now();
      const result = await startJob({ kind: 'parts', polys: [square(0, 0, 100, 50), square(40, 20, 20, 10)] }).promise;
      const ms = Math.round(performance.now() - t0), p = result.parts[0];
      const ev = [`Answer in ${ms} ms`, `Pieces: ${result.parts.length}`, p ? `Outer contours: ${p.outers.length}, holes: ${p.holes.length}, area: ${p.area.toFixed(1)} mm²` : 'No piece'];
      const ok = result.parts.length === 1 && p.outers.length === 1 && p.holes.length === 1 && Math.abs(p.area - (5000 - 200)) < 0.5;
      return ok ? pass(`The engine worker answered correctly in ${ms} ms.`, ev) : fail('The engine worker answered, but the piece is wrong.', ev);
    }
  },
  {
    id: 'health.harfbuzz', category: 'health', kind: 'auto', title: 'audit.c.harfbuzz', severity: 'critical', component: 'harfbuzzjs (WebAssembly)',
    explain: 'HarfBuzz shapes Khmer text from the font file. It is loaded as WebAssembly the first time text is converted.',
    recommend: 'If it fails, the deployment is missing the .wasm file or the Content-Security-Policy lacks \'wasm-unsafe-eval\'.',
    timeout: 20000,
    run: async () => {
      const t0 = performance.now();
      const hb = await harfbuzz();
      const ok = typeof hb.shape === 'function' && typeof hb.Buffer === 'function';
      const ms = Math.round(performance.now() - t0);
      return ok ? pass(`HarfBuzz is loaded (${ms} ms).`) : fail('HarfBuzz loaded but its API is missing.');
    }
  },
  {
    id: 'health.files', category: 'health', kind: 'auto', title: 'audit.c.files', severity: 'high', component: 'Deployment (public/, sw.js)',
    explain: 'Fetches the app’s own files from where it is served now: the page, the manifest, the offline worker, the icon, the two default fonts the text engine reads, and a sample. A missing file means a broken or outdated deployment.',
    recommend: 'Deploy again from this repository; check that public/fonts and the generated sw.js are in the output folder.',
    run: async () => {
      const files = ['', 'manifest.webmanifest', 'icon-192.png', 'fonts/RiebCNC-Khmer-Regular.ttf', 'fonts/KhmerOS-Content.ttf', 'fonts/RiebCNC-Khmer-Regular.woff2', 'samples/block-letters.svg'];
      if (import.meta.env.PROD) files.push('sw.js');
      const res = await Promise.all(files.map(async f => ({ f: f || '(the page)', r: await fetchStatus(appUrl(f), { cache: 'no-store' }) })));
      const ev = res.map(({ f, r }) => `${r.ok ? '✓' : '✗'} ${f}: ${r.status || r.error}`);
      const bad = res.filter(x => !x.r.ok);
      if (!import.meta.env.PROD) ev.push('sw.js not checked: the development server does not build it.');
      if (bad.length && !navigator.onLine) return skip('Offline: files could not be fetched.', ev);
      return bad.length ? fail(`${plural(bad.length, 'file')} could not be loaded: ${bad.map(x => x.f).join(', ')}.`, ev) : pass(`All ${files.length} files load.`, ev);
    }
  },
  {
    id: 'health.navigation', category: 'health', kind: 'auto', title: 'audit.c.navigation', severity: 'medium', component: 'src/features/design/commands.ts, src/app/i18n*.ts',
    explain: 'The app has no URL routes; its screens and windows open from menu commands. This checks that every menu entry points at a command that exists, that commands are unique, and that every text has both languages with the same {placeholders}.',
    recommend: 'Fix the menu entry or translation named in the evidence.',
    run: async () => {
      const ids = new Set(COMMANDS.map(c => c.id)), ev: string[] = [];
      if (ids.size !== COMMANDS.length) ev.push(`Duplicate command ids: ${COMMANDS.length - ids.size}`);
      for (const m of MENUS) for (const id of m.items) if (id !== '|' && !ids.has(id)) ev.push(`Menu ${m.id} → unknown command ${id}`);
      const text = translationProblems();
      ev.push(...text.map(p => `Text ${p.key}: ${p.problem === 'empty' ? 'empty in one language' : 'placeholders differ between English and Khmer'}`));
      const entries = MENUS.reduce((n, m) => n + m.items.filter(i => i !== '|').length, 0);
      return ev.length ? fail(`${plural(ev.length, 'problem')} in menus or texts.`, ev) : pass(`${MENUS.length} menus with ${entries} entries all lead to existing commands; every text exists in both languages.`);
    }
  },
  {
    id: 'health.screen', category: 'health', kind: 'auto', title: 'audit.c.screen', severity: 'medium', component: 'src/app/App.tsx',
    explain: 'The screen behind this window is built as expected: the top bar, exactly one main area, and the current screen’s own content.',
    recommend: 'A missing part means a screen failed to render; check the console evidence of the health checks above.',
    run: async () => {
      const section = uiStore.get().section;
      const top = appElements('[data-testid="topbar"]').length, mains = appElements('main').length, app = appElements('[data-testid="app"]').length;
      const ev = [`Screen: ${section}`, `Top bar: ${top}`, `Main areas: ${mains}`, `App root: ${app}`];
      const content = section === 'home' ? '[data-testid="home"]' : section === 'design' ? '[data-testid="design-canvas"]' : section === 'shop' ? '.shop' : section === 'quick' ? '.quick' : '.workspace, .ws-canvas';
      const has = appElements(content).length;
      ev.push(`Content (${content}): ${has}`, ...appElements('main').map(m => `main: ${describe(m)}`));
      return top === 1 && mains === 1 && app === 1 && has > 0 ? pass(`The ${section} screen has its top bar, one main area and its content.`, ev) : fail('Part of the screen is missing or doubled.', ev);
    }
  }
];
