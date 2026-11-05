import type { MachineProfile, Project } from '../types/project';
import { projectThumb, type Thumb } from './thumbnail';

const DB_NAME = 'rieb-snor-cnc', DB_VERSION = 1;

/** `thumb` is absent in summaries saved before thumbnails existed. */
export interface ProjectSummary { id: string; name: string; updatedAt: string; designs: number; sheets: number; thumb?: Thumb }

export class StorageError extends Error {
  /** 'conflict': another tab saved this project after this tab last loaded or saved it, so nothing was written. */
  constructor(public reason: 'unavailable' | 'quota' | 'failed' | 'conflict', cause?: unknown) {
    super(`Local storage ${reason}${cause instanceof Error ? ': ' + cause.message : ''}`);
  }
}

let opening: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  opening ??= new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new StorageError('unavailable')); return; }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      db.createObjectStore('projects', { keyPath: 'id' });
      db.createObjectStore('summaries', { keyPath: 'id' });
      db.createObjectStore('profiles', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(new StorageError('unavailable', req.error));
    req.onblocked = () => reject(new StorageError('unavailable'));
  });
  opening.catch(() => { opening = null; });
  return opening;
}

type StoreName = 'projects' | 'summaries' | 'profiles';

async function tx<T>(stores: StoreName[], mode: IDBTransactionMode, work: (t: IDBTransaction) => IDBRequest<T> | void): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    let t: IDBTransaction, req: IDBRequest<T> | void;
    const fail = (e: DOMException | null) => reject(new StorageError(e?.name === 'QuotaExceededError' ? 'quota' : 'failed', e));
    try {
      t = db.transaction(stores, mode);
      req = work(t);
    } catch (e) { reject(new StorageError('failed', e)); return; }
    t.oncomplete = () => resolve(req ? req.result : undefined as T);
    t.onerror = () => fail(t.error);
    t.onabort = () => fail(t.error);
  });
}

const summaryOf = (p: Project): ProjectSummary => ({
  id: p.id, name: p.name, updatedAt: p.updatedAt, designs: p.designs.length,
  sheets: p.layouts.find(l => l.id === p.activeLayoutId)?.sheets.length ?? 0, thumb: safeThumb(p)
});

/** A drawing problem never stops a project from saving. */
function safeThumb(p: Project): Thumb | undefined {
  try { return projectThumb(p); } catch { return undefined; }
}

export const saveProject = (p: Project): Promise<void> => tx(['projects', 'summaries'], 'readwrite', t => {
  t.objectStore('projects').put(p);
  t.objectStore('summaries').put(summaryOf(p));
});

/**
 * Saves a project only if the stored copy is still the one this tab knows: `expected` is the `updatedAt` this tab last
 * loaded or saved, or null for a project it has never stored. The check and the write are one transaction, so another
 * tab cannot slip a save in between. A mismatch writes nothing and rejects with a 'conflict' StorageError.
 */
export async function saveProjectChecked(p: Project, expected: string | null): Promise<void> {
  const db = await open();
  return new Promise<void>((resolve, reject) => {
    let t: IDBTransaction, conflict = false;
    try {
      t = db.transaction(['projects', 'summaries'], 'readwrite');
      const projects = t.objectStore('projects');
      const get = projects.get(p.id);
      get.onsuccess = () => {
        const stored = get.result as Project | undefined;
        if (stored && stored.updatedAt !== expected && stored.updatedAt !== p.updatedAt) { conflict = true; t.abort(); return; }
        projects.put(p);
        t.objectStore('summaries').put(summaryOf(p));
      };
    } catch (e) { reject(new StorageError('failed', e)); return; }
    t.oncomplete = () => resolve();
    t.onerror = () => { if (!conflict) reject(new StorageError(t.error?.name === 'QuotaExceededError' ? 'quota' : 'failed', t.error)); };
    t.onabort = () => reject(conflict ? new StorageError('conflict') : new StorageError(t.error?.name === 'QuotaExceededError' ? 'quota' : 'failed', t.error));
  });
}

export const loadProject = (id: string): Promise<Project | undefined> =>
  tx<Project | undefined>(['projects'], 'readonly', t => t.objectStore('projects').get(id));

export async function listProjects(): Promise<ProjectSummary[]> {
  const all = await tx<ProjectSummary[]>(['summaries'], 'readonly', t => t.objectStore('summaries').getAll());
  return all.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export const deleteProject = (id: string): Promise<void> => tx(['projects', 'summaries'], 'readwrite', t => {
  t.objectStore('projects').delete(id);
  t.objectStore('summaries').delete(id);
});

export const saveProfiles = (list: MachineProfile[]): Promise<void> => tx(['profiles'], 'readwrite', t => {
  const s = t.objectStore('profiles');
  s.clear();
  for (const p of list) s.put(p);
});

export const loadProfiles = (): Promise<MachineProfile[]> => tx<MachineProfile[]>(['profiles'], 'readonly', t => t.objectStore('profiles').getAll());

export const clearAll = (): Promise<void> => tx(['projects', 'summaries', 'profiles'], 'readwrite', t => {
  for (const s of ['projects', 'summaries', 'profiles'] as const) t.objectStore(s).clear();
});
