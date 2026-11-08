/**
 * What went wrong while this page has been open, for the system audit: uncaught errors, rejected promises nobody
 * handled, console errors and warnings, errors caught by the React error boundary, and how startup went. Nothing here
 * changes how the app behaves: console calls still reach the console unchanged. Messages are cut short and stay in this
 * tab's memory; only a React crash is remembered in this browser so the next visit can report it.
 */

export type LogKind = 'error' | 'rejection' | 'console-error' | 'console-warn' | 'react';
export interface LogEntry { kind: LogKind; message: string; at: string; source?: string }

/** `unreadable`: the last project was found but could not be read (why). */
export interface StartupRecord { at: string; ms: number; storage: 'ok' | 'unavailable' | 'blocked'; restored: boolean; unreadable?: string }

const MAX = 200, MAX_TEXT = 400;
const entries: LogEntry[] = [];
let startup: StartupRecord | null = null;
let installed = false;
const loadedAt = new Date().toISOString();

const CRASH_KEY = 'rieb-snor.lastCrash';

function text(v: unknown): string {
  if (v instanceof Error) return `${v.name}: ${v.message}`;
  if (typeof v === 'string') return v;
  try { return JSON.stringify(v); } catch { return String(v); }
}

export function record(kind: LogKind, message: string, source?: string): void {
  entries.push({ kind, message: message.slice(0, MAX_TEXT), at: new Date().toISOString(), source: source?.slice(0, 200) });
  if (entries.length > MAX) entries.splice(0, entries.length - MAX);
}

/** Starts listening. Safe to call more than once. */
export function installRuntimeLog(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  window.addEventListener('error', e => {
    // Resource errors (a failed <img>) have no message; they are not program errors.
    if (!e.message && !e.error) return;
    record('error', e.error ? text(e.error) : e.message, e.filename ? `${e.filename}:${e.lineno}:${e.colno}` : undefined);
  });
  window.addEventListener('unhandledrejection', e => record('rejection', text(e.reason)));
  for (const [method, kind] of [['error', 'console-error'], ['warn', 'console-warn']] as const) {
    const original = console[method].bind(console);
    console[method] = (...args: unknown[]) => {
      try { record(kind, args.map(text).join(' ')); } catch { /* logging must never break the call */ }
      original(...args);
    };
  }
}

/** Called by the error boundary; also kept in this browser so the audit after a reload can still say it happened. */
export function recordCrash(error: unknown, componentStack?: string): void {
  const message = text(error);
  record('react', message, componentStack?.trim().split('\n')[0]);
  try { localStorage.setItem(CRASH_KEY, JSON.stringify({ at: new Date().toISOString(), message: message.slice(0, MAX_TEXT) })); } catch { /* only a report */ }
}

export function lastCrash(): { at: string; message: string } | null {
  try {
    const v = JSON.parse(localStorage.getItem(CRASH_KEY) || 'null');
    return v && typeof v.at === 'string' && typeof v.message === 'string' ? v : null;
  } catch { return null; }
}

export function recordStartup(r: Omit<StartupRecord, 'at'>): void {
  startup = { ...r, at: new Date().toISOString() };
}

export const runtimeEntries = (): readonly LogEntry[] => entries;
export const startupRecord = (): StartupRecord | null => startup;
export const pageLoadedAt = (): string => loadedAt;
export const runtimeLogInstalled = (): boolean => installed;
