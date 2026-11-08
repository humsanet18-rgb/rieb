import type { MachineProfile, Project } from '../types/project';
import { projectThumb, type Thumb } from './thumbnail';

export const DB_NAME = 'rieb-snor-cnc';
/** Version 2 added the Trash (`trash` and `trashProjects`). Upgrading only adds stores; nothing stored is changed. */
const DB_VERSION = 2;

/** `thumb` is absent in summaries saved before thumbnails existed. */
export interface ProjectSummary { id: string; name: string; updatedAt: string; designs: number; sheets: number; thumb?: Thumb }
/** A project in the Trash: its list entry and when it was moved there. The project itself is kept in full until deleted permanently. */
export interface TrashSummary extends ProjectSummary { deletedAt: string }

export class StorageError extends Error {
  /**
   * 'conflict': another tab saved this project after this tab last loaded or saved it, so nothing was written.
   * 'missing': the record asked for is no longer stored (another tab deleted it), so nothing was changed.
   * 'blocked': a tab still running an older version holds the database open, so this version cannot upgrade it yet.
   */
  constructor(public reason: 'unavailable' | 'quota' | 'failed' | 'conflict' | 'missing' | 'blocked', cause?: unknown) {
    super(`Local storage ${reason}${cause instanceof Error ? ': ' + cause.message : ''}`);
  }
}

type StoreName = 'projects' | 'summaries' | 'profiles' | 'trash' | 'trashProjects';
export const STORES: StoreName[] = ['projects', 'summaries', 'profiles', 'trash', 'trashProjects'];

const summaryOf = (p: Project): ProjectSummary => ({
  id: p.id, name: p.name, updatedAt: p.updatedAt, designs: p.designs.length,
  sheets: p.layouts.find(l => l.id === p.activeLayoutId)?.sheets.length ?? 0, thumb: safeThumb(p)
});

/** A drawing problem never stops a project from saving. */
function safeThumb(p: Project): Thumb | undefined {
  try { return projectThumb(p); } catch { return undefined; }
}

const failure = (e: DOMException | null | undefined) => new StorageError(e?.name === 'QuotaExceededError' ? 'quota' : 'failed', e);

/** What moving to the Trash or restoring did: ids done, and ids no longer stored (deleted in another tab meanwhile). */
export interface MoveResult { done: string[]; missing: string[] }
/** A restored project whose id was taken in the meantime comes back as a copy under `as`; nothing is overwritten. */
export interface RestoreResult { restored: { id: string; as: string }[]; missing: string[] }

/**
 * Every read and write of the projects database. `projectDatabase(DB_NAME)` is the app's own; the system audit runs the
 * same code against a throwaway database of its own name, so testing saving and deleting never touches real work.
 */
export function projectDatabase(name: string) {
  let opening: Promise<IDBDatabase> | null = null;
  function open(): Promise<IDBDatabase> {
    opening ??= new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') { reject(new StorageError('unavailable')); return; }
      const req = indexedDB.open(name, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const s of STORES) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: 'id' });
      };
      req.onsuccess = () => {
        const db = req.result;
        // A newer version opened in another tab: step aside so its upgrade can run; the next call here opens again.
        db.onversionchange = () => { db.close(); opening = null; };
        resolve(db);
      };
      req.onerror = () => reject(new StorageError('unavailable', req.error));
      // Tabs on this version close their connection when asked (onversionchange); one on an older version may not.
      req.onblocked = () => reject(new StorageError('blocked'));
    });
    opening.catch(() => { opening = null; });
    return opening;
  }

  async function tx<T>(stores: StoreName[], mode: IDBTransactionMode, work: (t: IDBTransaction) => IDBRequest<T> | void): Promise<T> {
    const db = await open();
    return new Promise<T>((resolve, reject) => {
      let t: IDBTransaction, req: IDBRequest<T> | void;
      try {
        t = db.transaction(stores, mode);
        req = work(t);
      } catch (e) { reject(new StorageError('failed', e)); return; }
      t.oncomplete = () => resolve(req ? req.result : undefined as T);
      t.onerror = () => reject(failure(t.error));
      t.onabort = () => reject(failure(t.error));
    });
  }

  /**
   * One transaction whose reads decide what it writes. `work` gets the stores and returns the value to resolve with once
   * everything is written; nothing counts as done until the transaction completes, so a failure never reports success.
   */
  async function txRead<T>(stores: StoreName[], work: (t: IDBTransaction, done: (v: T) => void) => void): Promise<T> {
    const db = await open();
    return new Promise<T>((resolve, reject) => {
      let t: IDBTransaction, value: T | undefined;
      try {
        t = db.transaction(stores, 'readwrite');
        work(t, v => { value = v; });
      } catch (e) { reject(new StorageError('failed', e)); return; }
      t.oncomplete = () => resolve(value as T);
      t.onerror = () => reject(failure(t.error));
      t.onabort = () => reject(failure(t.error));
    });
  }

  const saveProject = (p: Project): Promise<void> => tx(['projects', 'summaries'], 'readwrite', t => {
    t.objectStore('projects').put(p);
    t.objectStore('summaries').put(summaryOf(p));
  });

  /**
   * Saves a project only if the stored copy is still the one this tab knows: `expected` is the `updatedAt` this tab last
   * loaded or saved, or null for a project it has never stored. The check and the write are one transaction, so another
   * tab cannot slip a save in between. A mismatch writes nothing and rejects with a 'conflict' StorageError.
   */
  async function saveProjectChecked(p: Project, expected: string | null): Promise<void> {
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
      t.onerror = () => { if (!conflict) reject(failure(t.error)); };
      t.onabort = () => reject(conflict ? new StorageError('conflict') : failure(t.error));
    });
  }

  const loadProject = (id: string): Promise<Project | undefined> =>
    tx<Project | undefined>(['projects'], 'readonly', t => t.objectStore('projects').get(id));

  async function listProjects(): Promise<ProjectSummary[]> {
    const all = await tx<ProjectSummary[]>(['summaries'], 'readonly', t => t.objectStore('summaries').getAll());
    return all.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  /**
   * Moves projects to the Trash in one transaction: each project and its list entry leave the project list and are kept
   * whole in the Trash. Ids no longer stored are reported, not invented.
   */
  const moveToTrash = (ids: string[], deletedAt = new Date().toISOString()): Promise<MoveResult> =>
    txRead<MoveResult>(['projects', 'summaries', 'trash', 'trashProjects'], (t, done) => {
      const result: MoveResult = { done: [], missing: [] };
      const projects = t.objectStore('projects'), summaries = t.objectStore('summaries');
      for (const id of new Set(ids)) {
        const get = projects.get(id), sum = summaries.get(id);
        sum.onsuccess = () => {
          const p = get.result as Project | undefined;
          if (!p) { result.missing.push(id); return; }
          const s = (sum.result as ProjectSummary | undefined) ?? summaryOf(p);
          t.objectStore('trashProjects').put(p);
          t.objectStore('trash').put({ ...s, deletedAt } satisfies TrashSummary);
          projects.delete(id);
          summaries.delete(id);
          result.done.push(id);
        };
      }
      done(result);
    });

  async function listTrash(): Promise<TrashSummary[]> {
    const all = await tx<TrashSummary[]>(['trash'], 'readonly', t => t.objectStore('trash').getAll());
    return all.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
  }

  /**
   * Puts projects back in the project list. If a project with the same id has been stored meanwhile (another tab saved
   * it again), the trashed version comes back as a copy under a new id from `copyId`, renamed by `copyName`.
   */
  const restoreFromTrash = (ids: string[], copyId: () => string, copyName: (name: string) => string): Promise<RestoreResult> =>
    txRead<RestoreResult>(['projects', 'summaries', 'trash', 'trashProjects'], (t, done) => {
      const result: RestoreResult = { restored: [], missing: [] };
      const projects = t.objectStore('projects');
      for (const id of new Set(ids)) {
        const get = t.objectStore('trashProjects').get(id), taken = projects.get(id);
        taken.onsuccess = () => {
          const p = get.result as Project | undefined;
          if (!p) { result.missing.push(id); return; }
          const back: Project = taken.result ? { ...p, id: copyId(), name: copyName(p.name) } : p;
          projects.put(back);
          t.objectStore('summaries').put(summaryOf(back));
          t.objectStore('trash').delete(id);
          t.objectStore('trashProjects').delete(id);
          result.restored.push({ id, as: back.id });
        };
      }
      done(result);
    });

  /** Deletes projects from the Trash for good. Only what is in the Trash can be deleted this way. */
  const deleteForever = (ids: string[]): Promise<MoveResult> =>
    txRead<MoveResult>(['trash', 'trashProjects'], (t, done) => {
      const result: MoveResult = { done: [], missing: [] };
      for (const id of new Set(ids)) {
        const key = t.objectStore('trash').getKey(id), full = t.objectStore('trashProjects').getKey(id);
        full.onsuccess = () => {
          if (key.result === undefined && full.result === undefined) { result.missing.push(id); return; }
          t.objectStore('trash').delete(id);
          t.objectStore('trashProjects').delete(id);
          result.done.push(id);
        };
      }
      done(result);
    });

  /** Empties the Trash; resolves to how many projects were in it. */
  const emptyTrash = (): Promise<number> =>
    txRead<number>(['trash', 'trashProjects'], (t, done) => {
      const count = t.objectStore('trash').count();
      count.onsuccess = () => {
        done(count.result);
        t.objectStore('trash').clear();
        t.objectStore('trashProjects').clear();
      };
    });

  const saveProfiles = (list: MachineProfile[]): Promise<void> => tx(['profiles'], 'readwrite', t => {
    const s = t.objectStore('profiles');
    s.clear();
    for (const p of list) s.put(p);
  });

  const loadProfiles = (): Promise<MachineProfile[]> => tx<MachineProfile[]>(['profiles'], 'readonly', t => t.objectStore('profiles').getAll());

  const clearAll = (): Promise<void> => tx(STORES, 'readwrite', t => {
    for (const s of STORES) t.objectStore(s).clear();
  });

  /** Read-only view of everything stored, for the system audit's integrity checks. */
  async function inventory(): Promise<{ stores: string[]; projects: Project[]; summaries: ProjectSummary[]; trash: TrashSummary[]; trashIds: string[]; profiles: MachineProfile[] }> {
    const db = await open();
    const stores = [...db.objectStoreNames];
    const getAll = <T,>(s: StoreName) => tx<T[]>([s], 'readonly', t => t.objectStore(s).getAll());
    const keys = (s: StoreName) => tx<IDBValidKey[]>([s], 'readonly', t => t.objectStore(s).getAllKeys());
    const [projects, summaries, trash, trashIds, profiles] = await Promise.all([
      getAll<Project>('projects'), getAll<ProjectSummary>('summaries'), getAll<TrashSummary>('trash'), keys('trashProjects'), getAll<MachineProfile>('profiles')
    ]);
    return { stores, projects, summaries, trash, trashIds: trashIds.map(String), profiles };
  }

  /** Closes the connection; the next call opens it again. */
  async function close(): Promise<void> {
    const p = opening;
    opening = null;
    if (p) (await p.catch(() => null))?.close();
  }

  return {
    saveProject, saveProjectChecked, loadProject, listProjects, moveToTrash, listTrash, restoreFromTrash, deleteForever, emptyTrash,
    saveProfiles, loadProfiles, clearAll, inventory, close
  };
}

export type ProjectDatabase = ReturnType<typeof projectDatabase>;

const main = projectDatabase(DB_NAME);

export const saveProject = (p: Project) => main.saveProject(p);
export const saveProjectChecked = (p: Project, expected: string | null) => main.saveProjectChecked(p, expected);
export const loadProject = (id: string) => main.loadProject(id);
export const listProjects = () => main.listProjects();
export const moveToTrash = (ids: string[], deletedAt?: string) => main.moveToTrash(ids, deletedAt);
export const listTrash = () => main.listTrash();
export const restoreFromTrash = (ids: string[], copyId: () => string, copyName: (name: string) => string) => main.restoreFromTrash(ids, copyId, copyName);
export const deleteForever = (ids: string[]) => main.deleteForever(ids);
export const emptyTrash = () => main.emptyTrash();
export const saveProfiles = (list: MachineProfile[]) => main.saveProfiles(list);
export const loadProfiles = () => main.loadProfiles();
export const clearAll = () => main.clearAll();
export const inventory = () => main.inventory();
