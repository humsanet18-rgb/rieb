import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { allKeys } from '../../src/app/i18n';
import { auditStore, readHistory } from '../../src/features/audit/audit-store';
import { CHECKS } from '../../src/features/audit/checks';
import { fixOf, runAudit, runCheck, scoreOf } from '../../src/features/audit/runner';
import { reportName, toHtml, toJson } from '../../src/features/audit/report';
import type { CheckDef, CheckResult, Outcome, Status } from '../../src/features/audit/types';

const def = (id: string, run: () => Promise<Outcome>, extra: Partial<CheckDef> = {}): CheckDef => ({
  id, category: 'health', kind: 'auto', title: 'audit.c.startup', severity: 'medium', component: 'test', explain: 'e', recommend: 'r', run, ...extra
});
const result = (status: Status, severity: CheckResult['severity'] = 'medium', kind: CheckResult['kind'] = 'auto'): CheckResult => ({
  id: `${status}-${severity}-${Math.random()}`, category: 'health', kind, title: 't', severity, component: 'c', explain: 'e', recommend: 'r',
  status, summary: 's', evidence: [], checkedAt: '2026-01-01T00:00:00.000Z', ms: 1, fix: 'ok'
});

beforeEach(() => {
  localStorage.clear();
  auditStore.set({ history: [], running: null, stored: true });
});

describe('the checks', () => {
  it('each has a unique id, a title in both languages, and says what it checks and what to do', () => {
    const ids = CHECKS.map(c => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    const km = new Set(allKeys.km);
    for (const c of CHECKS) {
      expect(km.has(c.title), c.id).toBe(true);
      expect(c.explain.length, c.id).toBeGreaterThan(40);
      expect(c.recommend.length, c.id).toBeGreaterThan(20);
      expect(c.component, c.id).not.toBe('');
    }
    for (const cat of ['health', 'data', 'khmer', 'export', 'security', 'ui']) expect(CHECKS.some(c => c.category === cat), cat).toBe(true);
    // Machine behaviour and CorelDRAW are never claimed by an automatic check.
    expect(CHECKS.find(c => c.id === 'export.machine-run')?.kind).toBe('manual');
    expect(CHECKS.find(c => c.id === 'export.coreldraw')?.kind).toBe('manual');
    expect(CHECKS.find(c => c.id === 'security.dependencies')?.kind).toBe('manual');
  });
});

describe('the health score', () => {
  it('weights failures by severity and gives a warning half credit', () => {
    const s = scoreOf([result('pass', 'critical'), result('fail', 'low'), result('warn', 'medium')]);
    // critical 8 earned of 8, low 0 of 1, medium 1 of 2: 9 of 11.
    expect(s.health).toBe(Math.round((100 * 9) / 11));
    expect(s).toMatchObject({ passed: 1, failed: 1, warnings: 1, critical: 0, total: 3 });
  });

  it('counts critical failures and leaves out what nobody checked', () => {
    const s = scoreOf([result('fail', 'critical'), result('manual', 'critical', 'manual'), result('skipped', 'high'), result('error', 'high'), result('info', 'low')]);
    expect(s.health).toBe(0);
    expect(s).toMatchObject({ failed: 1, critical: 1, manual: 1, skipped: 1, errors: 1, info: 1 });
    expect(scoreOf([result('manual', 'high', 'manual'), result('skipped')]).health).toBeNull();
  });
});

describe('fix status', () => {
  it('is open while failing, fixed once it passes after failing, and ok otherwise', () => {
    const failed = { ...result('fail'), fix: 'open' as const };
    expect(fixOf('fail', undefined, 'now').fix).toBe('open');
    expect(fixOf('pass', failed, 'now')).toEqual({ fix: 'fixed', fixedAt: 'now' });
    expect(fixOf('pass', { ...result('pass'), fix: 'fixed', fixedAt: 'then' }, 'now')).toEqual({ fix: 'fixed', fixedAt: 'then' });
    expect(fixOf('pass', undefined, 'now').fix).toBe('ok');
    expect(fixOf('manual', undefined, 'now').fix).toBe('manual');
    expect(fixOf('error', failed, 'now').fix).toBe('unverified');
  });
});

describe('running checks', () => {
  it('turns a check that throws or hangs into “could not run”, never a pass', async () => {
    const broken = await runCheck(def('x', async () => { throw new Error('boom'); }), undefined);
    expect(broken.status).toBe('error');
    expect(broken.summary).toContain('boom');
    const slow = await runCheck(def('y', () => new Promise(() => undefined), { timeout: 30 }), undefined);
    expect(slow.status).toBe('error');
    expect(slow.fix).toBe('unverified');
  });

  it('keeps long evidence short', async () => {
    const r = await runCheck(def('z', async () => ({ status: 'fail', summary: 's', evidence: Array.from({ length: 40 }, (_, i) => `${i} ${'x'.repeat(500)}`) })), undefined);
    expect(r.evidence).toHaveLength(26);
    expect(r.evidence[0].length).toBeLessThanOrEqual(301);
    expect(r.evidence[25]).toBe('… 15 more');
  });

  it('stores each run, carries over checks outside the scope, and re-runs only what failed', async () => {
    let flaky: Status = 'fail';
    const defs = [def('a', async () => ({ status: 'pass', summary: 'a ok' })), def('b', async () => ({ status: flaky, summary: `b ${flaky}` }), { severity: 'critical' })];
    const first = await runAudit({ kind: 'full' }, defs);
    expect(first?.results.map(r => r.status)).toEqual(['pass', 'fail']);
    expect(first?.score.critical).toBe(1);
    flaky = 'pass';
    const again = await runAudit({ kind: 'failed' }, defs);
    expect(again?.scope.kind).toBe('failed');
    const a = again!.results.find(r => r.id === 'a')!, b = again!.results.find(r => r.id === 'b')!;
    expect(a.checkedAt).toBe(first!.results[0].checkedAt);
    expect(b).toMatchObject({ status: 'pass', fix: 'fixed' });
    expect(again?.score.health).toBe(100);
    // Nothing failed now, so there is nothing to re-run.
    expect(await runAudit({ kind: 'failed' }, defs)).toBeNull();
    // History survives a reload: it is read back from this browser's storage.
    expect(readHistory().map(r => r.id)).toEqual([again!.id, first!.id]);
  });

  it('runs one category or one check on its own', async () => {
    const defs = [def('a', async () => ({ status: 'pass', summary: '' })), def('b', async () => ({ status: 'warn', summary: '' }), { category: 'ui' })];
    const r = await runAudit({ kind: 'category', target: 'ui' }, defs);
    expect(r?.results.map(x => x.id)).toEqual(['b']);
    const one = await runAudit({ kind: 'single', target: 'a' }, defs);
    expect(one?.results.map(x => x.id)).toEqual(['a', 'b']);
  });
});

describe('reports', () => {
  it('export the findings as JSON and as an HTML page with every value escaped', async () => {
    const run = await runAudit({ kind: 'full' }, [def('evil', async () => ({ status: 'fail', summary: '<script>alert(1)</script>', evidence: ['<img src=x onerror=alert(1)>'] }))]);
    const json = JSON.parse(toJson(run!));
    expect(json.format).toBe('rieb-snor-audit');
    expect(json.results[0]).toMatchObject({ id: 'evil', status: 'fail', summary: '<script>alert(1)</script>' });
    const html = toHtml(run!);
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain("default-src 'none'");
    expect(reportName(run!, 'html')).toMatch(/^audit-\d{4}-\d{2}-\d{2}-\d{4}\.html$/);
  });
});

describe('real checks that run without a browser page', () => {
  const run = (id: string) => runCheck(CHECKS.find(c => c.id === id)!, undefined);

  it('the SVG export reads back to exact millimetres', async () => {
    const r = await run('export.svg');
    expect(r.status, r.evidence.join('\n')).toBe('pass');
  });

  it('the TAP file matches its cutting path move for move', async () => {
    const r = await run('export.tap');
    expect(r.status, r.evidence.join('\n')).toBe('pass');
  });

  it('reports, truthfully, that the TAP file sets no Mach3 units or modes', async () => {
    const r = await run('export.mach3-modes');
    expect(r.status).toBe('fail');
    expect(r.summary).toContain('G21');
    expect(r.evidence.some(l => l.startsWith('N00000 F'))).toBe(true);
  });

  it('flags the sample machine profile: no M5 and no machine travel', async () => {
    expect((await run('export.wire-off')).status).toBe('fail');
    expect((await run('export.profile')).status).toBe('fail');
  });

  it('skips the current-job checks when the open document has no layout', async () => {
    expect((await run('export.current-tap')).status).toBe('skipped');
    expect((await run('export.entry')).status).toBe('skipped');
  });

  it('refuses hostile project and SVG files without side effects', async () => {
    const r = await run('security.files');
    expect(r.status, r.evidence.join('\n')).toBe('pass');
  });

  it('runs the storage self-test on a throwaway database and leaves the real one alone', async () => {
    const r = await run('data.selftest');
    expect(r.status, r.evidence.join('\n')).toBe('pass');
    expect(r.evidence.filter(l => l.startsWith('✓'))).toHaveLength(10);
    const names = (await indexedDB.databases()).map(d => d.name);
    expect(names).not.toContain('rieb-snor-cnc-audit-selftest');
  });

  it('checks the real storage: stores present and consistent', async () => {
    expect((await run('data.storage')).status).toBe('pass');
    expect((await run('data.index')).status).toBe('pass');
    expect((await run('data.readable')).status).toBe('pass');
  });

  it('checks every menu entry and translation', async () => {
    const r = await run('health.navigation');
    expect(r.status, r.evidence.join('\n')).toBe('pass');
  });
});
