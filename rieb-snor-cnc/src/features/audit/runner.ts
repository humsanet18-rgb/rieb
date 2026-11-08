import { translate } from '../../app/i18n';
import { uiStore } from '../../stores/ui-store';
import { auditStore, KEEP_RUNS, writeHistory } from './audit-store';
import { CHECKS } from './checks';
import type { AuditRun, CheckDef, CheckResult, FixStatus, Outcome, RunScope, Score, Severity, Status } from './types';

/** Weight of each severity in the health score. */
export const WEIGHT: Record<Severity, number> = { critical: 8, high: 4, medium: 2, low: 1 };
const CREDIT: Partial<Record<Status, number>> = { pass: 1, warn: 0.5, fail: 0 };

/**
 * Health score: over automatic checks that actually ran and found pass, warn or fail, the share of severity weight that
 * passed (a warning earns half). Manual, skipped, broken and informational checks do not count either way, so a score is
 * never raised by something nobody checked.
 */
export function scoreOf(results: CheckResult[]): Score {
  let got = 0, max = 0;
  const s: Score = { health: null, passed: 0, failed: 0, warnings: 0, critical: 0, manual: 0, skipped: 0, errors: 0, info: 0, total: results.length };
  for (const r of results) {
    if (r.status === 'pass') s.passed++;
    else if (r.status === 'fail') { s.failed++; if (r.severity === 'critical') s.critical++; }
    else if (r.status === 'warn') s.warnings++;
    else if (r.status === 'manual') s.manual++;
    else if (r.status === 'skipped') s.skipped++;
    else if (r.status === 'error') s.errors++;
    else s.info++;
    const c = CREDIT[r.status];
    if (r.kind === 'auto' && c !== undefined) { got += c * WEIGHT[r.severity]; max += WEIGHT[r.severity]; }
  }
  s.health = max ? Math.round((100 * got) / max) : null;
  return s;
}

const isProblem = (s: Status) => s === 'fail' || s === 'warn';

/** Open while failing; fixed once it passes after failing (until the next problem); manual and unverified as they are. */
export function fixOf(status: Status, prev: CheckResult | undefined, now: string): { fix: FixStatus; fixedAt?: string } {
  if (isProblem(status)) return { fix: 'open' };
  if (status === 'manual') return { fix: 'manual' };
  if (status === 'pass') {
    if (prev && isProblem(prev.status)) return { fix: 'fixed', fixedAt: now };
    if (prev?.fix === 'fixed') return { fix: 'fixed', fixedAt: prev.fixedAt };
    return { fix: 'ok' };
  }
  if (status === 'info') return { fix: 'ok' };
  return { fix: 'unverified' };
}

const MAX_EVIDENCE = 25, MAX_LINE = 300;
const trimEvidence = (lines: string[] | undefined) => (lines ?? []).slice(0, MAX_EVIDENCE).map(l => (l.length > MAX_LINE ? l.slice(0, MAX_LINE) + '…' : l))
  .concat((lines?.length ?? 0) > MAX_EVIDENCE ? [`… ${lines!.length - MAX_EVIDENCE} more`] : []);

/** Runs one check with a time limit. A check that throws or takes too long reports 'error', never 'pass'. */
export async function runCheck(def: CheckDef, prev: CheckResult | undefined, cancelled: () => boolean = () => false): Promise<CheckResult> {
  const t0 = performance.now(), at = new Date().toISOString();
  let out: Outcome;
  try {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const limit = new Promise<Outcome>(resolve => { timer = setTimeout(() => resolve({ status: 'error', summary: `Did not finish within ${(def.timeout ?? 20000) / 1000} s.` }), def.timeout ?? 20000); });
    out = await Promise.race([def.run({ cancelled }), limit]);
    clearTimeout(timer);
  } catch (e) {
    out = { status: 'error', summary: `The check itself failed: ${e instanceof Error ? e.message : String(e)}` };
  }
  const lang = uiStore.get().lang;
  return {
    id: def.id, category: def.category, kind: def.kind, title: translate(lang, def.title), severity: def.severity, component: def.component,
    explain: def.explain, recommend: out.recommendation ?? def.recommend, status: out.status, summary: out.summary, evidence: trimEvidence(out.evidence),
    checkedAt: at, ms: Math.round(performance.now() - t0), ...fixOf(out.status, prev, at)
  };
}

declare const __BUILD__: { version: string; time: string; commit: string };
const build = typeof __BUILD__ === 'undefined' ? { version: 'dev', time: '', commit: 'unknown' } : __BUILD__;

function environment(): AuditRun['environment'] {
  const w = typeof window === 'undefined' ? 0 : window.innerWidth, h = typeof window === 'undefined' ? 0 : window.innerHeight;
  return {
    app: `រៀបអក្សរ CNC ${build.version}`, build: build.time || 'development', commit: build.commit, userAgent: navigator.userAgent,
    viewport: `${w}×${h}`, width: w, screen: w < 600 ? 'phone' : w < 1024 ? 'tablet' : 'desktop', lang: uiStore.get().lang,
    url: typeof location === 'undefined' ? '' : location.origin + location.pathname, online: navigator.onLine
  };
}

/* ---------- running ---------- */

let stop = false;
export const cancelAudit = (): void => { stop = true; };

/** Which checks a scope covers, given the latest results. */
export function checksFor(scope: RunScope, latest: CheckResult[] | undefined, defs: CheckDef[] = CHECKS): CheckDef[] {
  if (scope.kind === 'category') return defs.filter(d => d.category === scope.target);
  if (scope.kind === 'single') return defs.filter(d => d.id === scope.target);
  if (scope.kind === 'failed') {
    const bad = new Set((latest ?? []).filter(r => r.status === 'fail' || r.status === 'warn' || r.status === 'error').map(r => r.id));
    return defs.filter(d => bad.has(d.id));
  }
  return defs;
}

/**
 * Runs the checks of `scope` one after another and stores the run. Results of checks outside the scope are carried over
 * from the latest run with their own times, so each stored run is a complete picture. Resolves to the run, or null when
 * another run is already going or the scope is empty.
 */
export async function runAudit(scope: RunScope, defs: CheckDef[] = CHECKS): Promise<AuditRun | null> {
  if (auditStore.get().running) return null;
  const latest = auditStore.get().history[0];
  const list = checksFor(scope, latest?.results, defs);
  if (!list.length) return null;
  stop = false;
  const startedAt = new Date().toISOString();
  const prevOf = new Map((latest?.results ?? []).map(r => [r.id, r]));
  const fresh = new Map<string, CheckResult>();
  auditStore.patch({ running: { done: 0, total: list.length, current: '' } });
  try {
    for (let i = 0; i < list.length; i++) {
      if (stop) break;
      const def = list[i];
      auditStore.patch({ running: { done: i, total: list.length, current: translate(uiStore.get().lang, def.title) } });
      // Let the progress paint before a heavy check.
      await new Promise(r => setTimeout(r));
      fresh.set(def.id, await runCheck(def, prevOf.get(def.id), () => stop));
    }
  } finally {
    auditStore.patch({ running: null });
  }
  const results = defs.map(d => fresh.get(d.id) ?? prevOf.get(d.id)).filter((r): r is CheckResult => !!r);
  const run: AuditRun = {
    id: `audit-${Date.now().toString(36)}`, startedAt, finishedAt: new Date().toISOString(), scope, cancelled: fresh.size < list.length,
    environment: environment(), results, score: scoreOf(results)
  };
  const history = [run, ...auditStore.get().history].slice(0, KEEP_RUNS);
  auditStore.patch({ history, stored: writeHistory(history) });
  return run;
}
