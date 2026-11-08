import type { Outcome } from '../types';

export const pass = (summary: string, evidence?: string[]): Outcome => ({ status: 'pass', summary, evidence });
export const warn = (summary: string, evidence?: string[], recommendation?: string): Outcome => ({ status: 'warn', summary, evidence, recommendation });
export const fail = (summary: string, evidence?: string[], recommendation?: string): Outcome => ({ status: 'fail', summary, evidence, recommendation });
export const skip = (summary: string, evidence?: string[]): Outcome => ({ status: 'skipped', summary, evidence });
export const info = (summary: string, evidence?: string[]): Outcome => ({ status: 'info', summary, evidence });
export const manual = (summary: string, evidence?: string[]): Outcome => ({ status: 'manual', summary, evidence });

export const time = (iso: string): string => new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'medium' });
export const plural = (n: number, one: string, many = one + 's'): string => `${n} ${n === 1 ? one : many}`;

/** The app's own files, relative to where it is served (it may live in a sub-folder). */
export const appUrl = (path: string): string => `${import.meta.env.BASE_URL}${path}`;

/** Fetches with a time limit; resolves to the response or the error message. */
export async function fetchStatus(url: string, init: RequestInit = {}, ms = 10000): Promise<{ ok: boolean; status: number; res?: Response; error?: string }> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    const res = await fetch(url, { ...init, signal: ctl.signal });
    return { ok: res.ok, status: res.status, res };
  } catch (e) {
    return { ok: false, status: 0, error: e instanceof Error ? e.message : String(e) };
  } finally { clearTimeout(timer); }
}

/** The audit window and its children are never part of what the UI checks look at. */
export const AUDIT_ROOT = '[data-testid="audit-modal"], [data-audit-root]';

/** Elements of the app on screen now, outside the audit window. */
export function appElements<T extends Element = HTMLElement>(selector: string): T[] {
  return [...document.querySelectorAll<T>(selector)].filter(e => !e.closest(AUDIT_ROOT));
}

export function visible(e: Element): boolean {
  if (!(e instanceof HTMLElement) && !(e instanceof SVGElement)) return false;
  const r = e.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return false;
  const s = getComputedStyle(e);
  return s.visibility !== 'hidden' && s.display !== 'none';
}

/** A short, recognisable name for an element in a report: its test id, id, label or tag and class. */
export function describe(e: Element): string {
  const tid = e.getAttribute('data-testid');
  if (tid) return `[data-testid="${tid}"]`;
  if (e.id) return `#${e.id}`;
  const cls = typeof e.className === 'string' ? e.className.trim().split(/\s+/).slice(0, 2).join('.') : '';
  return `${e.tagName.toLowerCase()}${cls ? '.' + cls : ''}`;
}
