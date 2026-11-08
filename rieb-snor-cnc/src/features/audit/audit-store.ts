import { Store } from '../../stores/store';
import type { AuditRun } from './types';

/** The last audit runs, newest first, kept in this browser so history survives a reload. */
const HISTORY_KEY = 'rieb-snor.audit.history';
export const KEEP_RUNS = 8;

export function readHistory(): AuditRun[] {
  try {
    const v = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    return Array.isArray(v) ? v.filter(r => r && typeof r.id === 'string' && Array.isArray(r.results) && r.environment && r.score) : [];
  } catch { return []; }
}

/** Keeps as many of the newest runs as fit; false when not even one could be stored (it is still shown). */
export function writeHistory(list: AuditRun[]): boolean {
  for (let keep = Math.min(KEEP_RUNS, list.length); keep > 0; keep--) {
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, keep))); return true; }
    catch { /* too big: keep fewer */ }
  }
  return list.length === 0;
}

export interface AuditState {
  history: AuditRun[];
  running: { done: number; total: number; current: string } | null;
  /** False when the last run could not be kept in this browser's storage. */
  stored: boolean;
}

export const auditStore = new Store<AuditState>({ history: readHistory(), running: null, stored: true });

export function clearHistory(): void {
  try { localStorage.removeItem(HISTORY_KEY); } catch { /* nothing kept */ }
  auditStore.patch({ history: [] });
}
