import type { Key } from '../../app/i18n';

export type Category = 'health' | 'data' | 'khmer' | 'export' | 'security' | 'ui';
export const CATEGORIES: Category[] = ['health', 'data', 'khmer', 'export', 'security', 'ui'];

export type Severity = 'critical' | 'high' | 'medium' | 'low';

/**
 * auto: the app checks it itself, now, in this browser.
 * manual: a person has to do it (a real machine, CorelDRAW, `npm audit`); the audit lists it but never claims a result.
 */
export type CheckKind = 'auto' | 'manual';

/**
 * pass / warn / fail: what an automatic check found.
 * skipped: it could not apply this time (no cutting path in the open document, say), so it found nothing either way.
 * manual: waits for a person. error: the check itself broke; nothing is known.
 * info: a fact worth knowing that is neither good nor bad.
 */
export type Status = 'pass' | 'warn' | 'fail' | 'skipped' | 'manual' | 'error' | 'info';

/** What a check function returns. Evidence is what was measured or read, shown as is. */
export interface Outcome {
  status: Status;
  /** One line saying what was found. */
  summary: string;
  evidence?: string[];
  /** Overrides the check's own advice when the finding needs something more specific. */
  recommendation?: string;
}

export interface CheckDef {
  id: string;
  category: Category;
  kind: CheckKind;
  /** Translated title. */
  title: Key;
  /** How bad a failure is. A warning counts as half a failure in the score. */
  severity: Severity;
  /** The part of the app or the source file the check is about. */
  component: string;
  /** What is checked and why it matters (English, for the report). */
  explain: string;
  /** What to do when it fails or warns. */
  recommend: string;
  /** Longest it may take before it counts as broken (ms). */
  timeout?: number;
  run: (ctx: AuditContext) => Promise<Outcome>;
}

/** Stops a run between checks. */
export interface AuditContext { cancelled: () => boolean }

export type FixStatus = 'open' | 'fixed' | 'ok' | 'manual' | 'unverified';

/** One check's result inside a run: everything needed to show and export it without the definitions. */
export interface CheckResult {
  id: string;
  category: Category;
  kind: CheckKind;
  title: string;
  severity: Severity;
  component: string;
  explain: string;
  recommend: string;
  status: Status;
  summary: string;
  evidence: string[];
  checkedAt: string;
  ms: number;
  fix: FixStatus;
  /** When it last changed from failing to passing. */
  fixedAt?: string;
}

export interface RunScope { kind: 'full' | 'category' | 'failed' | 'single'; target?: string }

export interface AuditRun {
  id: string;
  startedAt: string;
  finishedAt: string;
  scope: RunScope;
  /** True when it was stopped before every check in its scope ran. */
  cancelled: boolean;
  environment: { app: string; build: string; commit: string; userAgent: string; viewport: string; width: number; screen: 'phone' | 'tablet' | 'desktop'; lang: string; url: string; online: boolean };
  /** Every check, latest result each: checks outside the scope keep the result (and time) of the run before. */
  results: CheckResult[];
  score: Score;
}

export interface Score {
  /** 0–100 over automatic checks that ran (pass, warn, fail), weighted by severity; null when none ran. */
  health: number | null;
  passed: number; failed: number; warnings: number; critical: number; manual: number; skipped: number; errors: number; info: number; total: number;
}
