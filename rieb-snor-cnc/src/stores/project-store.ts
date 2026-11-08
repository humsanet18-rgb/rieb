import { tr } from '../app/i18n';
import { defaultProfile, newId, newProject } from '../features/nesting/model';
import { loadProject, saveProfiles, saveProjectChecked, StorageError } from '../services/db';
import type { Layout, MachineProfile, Project } from '../types/project';
import { ask } from './confirm-store';
import { Store } from './store';

const HISTORY = 40;

export interface ProjectState {
  project: Project;
  past: Project[];
  future: Project[];
  profiles: MachineProfile[];
  saveState: 'saved' | 'saving' | 'error';
  saveError: StorageError['reason'] | null;
  /**
   * Goes up each time another document is opened or created. Work that runs in the background (nesting, import,
   * converting text) notes the session it started in and drops its result if the session has changed since.
   */
  session: number;
  /** A new document nothing has been done to yet. It is not stored until the first change. */
  pristine: boolean;
}

export const projectStore = new Store<ProjectState>({
  project: newProject(tr('project.defaultName')), past: [], future: [], profiles: [defaultProfile()], saveState: 'saved', saveError: null,
  session: 1, pristine: true
});

/** The session a background job started in; see `ProjectState.session`. */
export type SessionToken = number;
export const sessionToken = (): SessionToken => projectStore.get().session;
/** Whether a background job's document is still the one open. */
export const isCurrent = (token: SessionToken): boolean => projectStore.get().session === token;

/** Everything else that belongs to one document (selection, text draft, toolpaths…) resets through these. */
const switchListeners = new Set<() => void>();
export function onProjectSwitch(fn: () => void): () => void {
  switchListeners.add(fn);
  return () => { switchListeners.delete(fn); };
}

/**
 * The `updatedAt` this tab last loaded or saved, per project id. A save only goes through while the stored copy still
 * carries it, so a second tab can never be silently overwritten (see `saveProjectChecked`).
 */
const stamps = new Map<string, string | null>();

/**
 * A modal's editing session. Changes show live everywhere, but nothing is saved until Apply,
 * and Cancel puts back exactly what was there, history included.
 */
interface Transaction { project: Project; past: Project[]; future: Project[]; profiles: MachineProfile[]; saveState: ProjectState['saveState'] }
let txn: Transaction | null = null;

export const inTransaction = (): boolean => txn !== null;

export function beginTransaction(): void {
  if (txn) return;
  const s = projectStore.get();
  // A change still waiting for its save is written now: the window's own edits stay provisional, the work before it
  // must not wait for Apply or Cancel (a phone may close the tab in the meantime).
  if (s.saveState === 'saving') { clearTimeout(saveTimer); const before = s.project; void queueWrite(() => before); }
  txn = { project: s.project, past: s.past, future: s.future, profiles: s.profiles, saveState: s.saveState };
}

/** The save state to show for the project as it was when a session began: saved if it has been written since. */
const stateAfter = (t: Transaction): ProjectState['saveState'] =>
  t.saveState === 'saving' && stamps.get(t.project.id) === t.project.updatedAt ? 'saved' : t.saveState;

export function transactionDirty(): boolean {
  const s = projectStore.get();
  return !!txn && (s.project !== txn.project || s.profiles !== txn.profiles);
}

/** Keeps the session's changes as one undo step and saves them at once. */
export function commitTransaction(): void {
  if (!txn) return;
  const t = txn, s = projectStore.get();
  txn = null;
  if (s.project !== t.project) projectStore.patch({ past: [...t.past.slice(-HISTORY + 1), t.project], future: [], pristine: false });
  else projectStore.patch({ past: t.past, future: t.future });
  if (s.profiles !== t.profiles) void persistProfiles();
  const state = stateAfter(t);
  // Apply is a deliberate step: its result is written now.
  if (s.project !== t.project || state !== 'saved') { scheduleSave(); void flushSave(); }
  else projectStore.patch({ saveState: state });
}

export function rollbackTransaction(): void {
  if (!txn) return;
  const t = txn;
  txn = null;
  const state = stateAfter(t);
  projectStore.patch({ project: t.project, past: t.past, future: t.future, profiles: t.profiles, saveState: state });
  if (state !== 'saved') scheduleSave();
}

let saveTimer: ReturnType<typeof setTimeout> | undefined;
function scheduleSave() {
  clearTimeout(saveTimer);
  projectStore.patch({ saveState: 'saving' });
  // Inside a modal session nothing is written until Apply; the leave-page warning still covers it.
  if (txn) return;
  saveTimer = setTimeout(() => { void flushSave(); }, 600);
}

/** Saves run one after another, so two saves of the same document never race each other's conflict check. */
let chain: Promise<boolean> = Promise.resolve(true);

/** Writes the open document now. Resolves to false when it could not be saved (the status shows why). */
export function flushSave(): Promise<boolean> {
  clearTimeout(saveTimer);
  if (txn) return Promise.resolve(true);
  return queueWrite(() => projectStore.get().project);
}

/** Queues one write; `pick` chooses the version to write when its turn comes. */
function queueWrite(pick: () => Project): Promise<boolean> {
  const run = () => write(pick());
  chain = chain.then(run, run);
  return chain;
}

async function write(p: Project): Promise<boolean> {
  if (projectStore.get().pristine) return true;
  try {
    await saveProjectChecked(p, stamps.has(p.id) ? stamps.get(p.id)! : null);
    stamps.set(p.id, p.updatedAt);
    // A change made while this was being written has its own save coming; until then it is not saved.
    if (projectStore.get().project === p) projectStore.patch({ saveState: 'saved', saveError: null });
    return true;
  } catch (e) {
    if (projectStore.get().project.id === p.id) projectStore.patch({ saveState: 'error', saveError: e instanceof StorageError ? e.reason : 'failed' });
    return false;
  }
}

const stamp = (p: Project): Project => ({ ...p, updatedAt: new Date().toISOString() });

/** An undoable change. */
export function commit(fn: (p: Project) => Project): void {
  const s = projectStore.get(), next = fn(s.project);
  if (next === s.project) return;
  projectStore.patch({ project: stamp(next), past: [...s.past.slice(-HISTORY + 1), s.project], future: [], pristine: false });
  scheduleSave();
}

/** History only ever holds this document; anything else is dropped rather than restored over it. */
const sameDoc = (a: Project, b: Project) => a.id === b.id;

export function undo(): void {
  const s = projectStore.get(), prev = s.past[s.past.length - 1];
  if (!prev) return;
  if (!sameDoc(prev, s.project)) { projectStore.patch({ past: [], future: [] }); return; }
  projectStore.patch({ project: prev, past: s.past.slice(0, -1), future: [s.project, ...s.future], pristine: false });
  scheduleSave();
}

export function redo(): void {
  const s = projectStore.get(), [next, ...rest] = s.future;
  if (!next) return;
  if (!sameDoc(next, s.project)) { projectStore.patch({ past: [], future: [] }); return; }
  projectStore.patch({ project: next, past: [...s.past, s.project], future: rest, pristine: false });
  scheduleSave();
}

/**
 * Makes `project` the open document. History starts empty, and everything registered with `onProjectSwitch` resets,
 * so nothing from the previous document can show in this one. `stored` says whether the project came from storage;
 * a new one is not written until something changes. Prefer `switchProject`, which saves the old document first.
 */
export function loadInto(project: Project, profile?: MachineProfile, stored = true): void {
  clearTimeout(saveTimer);
  const s = projectStore.get();
  const profiles = profile && !s.profiles.some(p => p.id === profile.id) ? [...s.profiles, profile] : s.profiles;
  stamps.set(project.id, stored ? project.updatedAt : null);
  projectStore.patch({ project, past: [], future: [], profiles, saveState: 'saved', saveError: null, session: s.session + 1, pristine: !stored });
  if (profiles !== s.profiles) void persistProfiles();
  rememberLast(project.id);
  switchListeners.forEach(fn => fn());
  announce(project.id);
}

/**
 * Leaves the open document for another. The open one is saved first; if that fails, the operator decides whether to
 * leave it anyway. Resolves to false when the switch did not happen.
 */
export async function switchProject(project: Project, opts: { profile?: MachineProfile; stored?: boolean } = {}): Promise<boolean> {
  if (!(await flushSave())) {
    const s = projectStore.get();
    const leave = await ask({ title: tr('safety.unsaved.title'), body: tr('safety.unsaved.body', { name: s.project.name }), action: tr('safety.unsaved.leave'), danger: true });
    if (!leave) return false;
  }
  loadInto(project, opts.profile, opts.stored ?? true);
  return true;
}

/** A new, empty document with its own id; nothing of the open one comes with it. */
export function createDocument(name: string): Promise<boolean> {
  return switchProject(newProject(name), { stored: false });
}

/**
 * Save As: the open document becomes an independent copy under a new id and name, and that copy stays open. The
 * original keeps what was last saved to it. Undo history moves to the copy's id, so Undo can never reach the original.
 */
export async function saveProjectAs(name: string): Promise<boolean> {
  await flushSave();
  const s = projectStore.get(), id = newId('project'), now = new Date().toISOString();
  const retag = (p: Project): Project => ({ ...p, id, name });
  const project: Project = { ...retag(s.project), createdAt: now, updatedAt: now };
  try {
    await saveProjectChecked(project, null);
  } catch (e) {
    projectStore.patch({ saveState: 'error', saveError: e instanceof StorageError ? e.reason : 'failed' });
    return false;
  }
  stamps.set(id, now);
  projectStore.patch({ project, past: s.past.map(retag), future: s.future.map(retag), saveState: 'saved', saveError: null, pristine: false });
  rememberLast(id);
  announce(id);
  return true;
}

/**
 * After a save conflict: keep this tab's version as a new document, so neither version is lost.
 * The other tab's version stays under the original id.
 */
export function keepMineAsCopy(): Promise<boolean> {
  const p = projectStore.get().project;
  return saveProjectAs(tr('open.copyOf', { name: p.name }));
}

/** File → Save: writes the open document now, a new one that nothing was put on yet included. */
export function saveDocument(): Promise<boolean> {
  if (projectStore.get().pristine) projectStore.patch({ pristine: false });
  return flushSave();
}

/**
 * After a save conflict: open the version another tab saved, after the operator agrees to drop this tab's changes.
 * Resolves to false when they did not agree or the document is no longer stored.
 */
export async function reloadStored(): Promise<boolean> {
  const s = projectStore.get();
  if (!await ask({ title: tr('shell.conflict.reload'), body: tr('shell.conflict.discard', { name: s.project.name }), action: tr('shell.conflict.reload'), danger: true })) return false;
  const stored = await loadProject(s.project.id).catch(() => undefined);
  if (!stored) return false;
  loadInto(stored);
  return true;
}

/** Renames the open document as one undo step. */
export function renameProject(name: string): void {
  const v = name.trim().slice(0, 120);
  if (v && v !== projectStore.get().project.name) commit(p => ({ ...p, name: v }));
}

export async function persistProfiles(): Promise<void> {
  if (txn) { projectStore.patch({ saveState: 'saving' }); return; }
  try { await saveProfiles(projectStore.get().profiles); }
  catch (e) { projectStore.patch({ saveState: 'error', saveError: e instanceof StorageError ? e.reason : 'failed' }); }
}

export function setProfiles(profiles: MachineProfile[]): void {
  projectStore.patch({ profiles });
  void persistProfiles();
}

const LAST_KEY = 'rieb-snor.lastProject';
export function rememberLast(id: string): void {
  try { localStorage.setItem(LAST_KEY, id); } catch { /* opening the last project is only a convenience */ }
}
export function lastProjectId(): string | null {
  try { return localStorage.getItem(LAST_KEY); } catch { return null; }
}

/* ---------- other tabs ---------- */

/**
 * Tabs tell each other which document they have open. Saving is already safe (see `saveProjectChecked`); this warns
 * early, before two tabs edit the same document.
 */
const TAB = Math.random().toString(36).slice(2);
let channel: BroadcastChannel | null = null;
/** 'ask': is this document open anywhere? Tabs that have it open answer 'also'; nobody is warned by the question itself. */
type TabMessage = { type: 'opened' | 'also' | 'ask'; id: string; tab: string };
const otherTabListeners = new Set<(id: string) => void>();
/** Called with the document id when another tab has the same document open. */
export function onOtherTab(fn: (id: string) => void): () => void {
  otherTabListeners.add(fn);
  return () => { otherTabListeners.delete(fn); };
}
function tabs(): BroadcastChannel | null {
  if (channel || typeof BroadcastChannel === 'undefined') return channel;
  channel = new BroadcastChannel('rieb-snor.documents');
  channel.onmessage = (e: MessageEvent<TabMessage>) => {
    const m = e.data, open = projectStore.get().project.id;
    if (!m || m.tab === TAB || m.id !== open) return;
    if (m.type === 'ask') { channel?.postMessage({ type: 'also', id: open, tab: TAB } satisfies TabMessage); return; }
    if (m.type === 'opened') channel?.postMessage({ type: 'also', id: open, tab: TAB } satisfies TabMessage);
    otherTabListeners.forEach(fn => fn(open));
  };
  return channel;
}
function announce(id: string): void {
  try { tabs()?.postMessage({ type: 'opened', id, tab: TAB } satisfies TabMessage); } catch { /* only a warning */ }
}

/**
 * Whether another tab of this browser has the document open, asked over the tab channel. Tabs answer at once; no answer
 * within `wait` ms means none has it open. Without a channel (very old browsers) the answer is false.
 */
export function openElsewhere(id: string, wait = 250): Promise<boolean> {
  const ch = tabs();
  if (!ch) return Promise.resolve(false);
  return new Promise(resolve => {
    const hear = (e: MessageEvent<TabMessage>) => {
      if (e.data?.type === 'also' && e.data.id === id && e.data.tab !== TAB) finish(true);
    };
    const finish = (v: boolean) => { clearTimeout(timer); ch.removeEventListener('message', hear); resolve(v); };
    const timer = setTimeout(() => finish(false), wait);
    ch.addEventListener('message', hear);
    try { ch.postMessage({ type: 'ask', id, tab: TAB } satisfies TabMessage); } catch { finish(false); }
  });
}

export const activeLayout = (p: Project): Layout | null => p.layouts.find(l => l.id === p.activeLayoutId) ?? null;
export const activeProfile = (s: ProjectState): MachineProfile => s.profiles.find(p => p.id === s.project.profileId) ?? s.profiles[0];

export function setLayout(layout: Layout): void {
  commit(p => ({ ...p, layouts: p.layouts.map(l => l.id === layout.id ? layout : l) }));
}
