import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Project } from '../../src/types/project';

/**
 * Data safety of the open document, against an in-memory store that behaves like the IndexedDB one: a save only goes
 * through while the stored copy is the one this tab last read or wrote.
 */
const db = vi.hoisted(() => ({ projects: new Map<string, unknown>(), writes: 0 }));
vi.mock('../../src/services/db', async importOriginal => {
  const real = await importOriginal<typeof import('../../src/services/db')>();
  return {
    ...real,
    saveProjectChecked: vi.fn(async (p: Project, expected: string | null) => {
      const stored = db.projects.get(p.id) as Project | undefined;
      if (stored && stored.updatedAt !== expected && stored.updatedAt !== p.updatedAt) throw new real.StorageError('conflict');
      db.projects.set(p.id, structuredClone(p));
      db.writes++;
    }),
    saveProject: vi.fn(async (p: Project) => { db.projects.set(p.id, structuredClone(p)); db.writes++; }),
    loadProject: vi.fn(async (id: string) => structuredClone(db.projects.get(id)) as Project | undefined),
    saveProfiles: vi.fn(async () => undefined)
  };
});

const store = await import('../../src/stores/project-store');
const { projectStore, commit, undo, redo, flushSave, createDocument, switchProject, saveProjectAs, keepMineAsCopy, saveDocument, sessionToken, isCurrent, onProjectSwitch, beginTransaction, commitTransaction, rollbackTransaction } = store;

/** The letters on a document's page, as the Design view stores them. */
const letters = (text: string) => (p: Project): Project => ({
  ...p,
  document: { page: { w: 1000, h: 480 }, layers: [{ id: 'l1', name: 'Layer 1', visible: true, locked: false, items: [{ id: `t-${text}`, type: 'path', name: text }] }] }
} as unknown as Project);
const textOf = (p: Project | undefined) => ((p as unknown as { document?: { layers: { items: { name: string }[] }[] } })?.document?.layers ?? []).flatMap(l => l.items.map(i => i.name));
const stored = (id: string) => db.projects.get(id) as Project | undefined;
const later = () => new Promise(r => setTimeout(r, 5));

describe('documents are kept apart', () => {
  beforeEach(async () => {
    db.projects.clear(); db.writes = 0;
    await createDocument('start');
  });

  it('a new document is empty, has its own id and history, and is not stored until something changes', async () => {
    commit(letters('សួស្តី'));
    await flushSave();
    const a = projectStore.get().project;
    let switched = 0;
    const off = onProjectSwitch(() => { switched++; });
    expect(await createDocument('ឯកសារ ខ')).toBe(true);
    off();
    const s = projectStore.get();
    expect(s.project.id).not.toBe(a.id);
    expect(textOf(s.project)).toEqual([]);
    expect(s.past).toEqual([]);
    expect(s.future).toEqual([]);
    expect(s.pristine).toBe(true);
    expect(switched).toBe(1);
    await flushSave();
    expect(stored(s.project.id)).toBeUndefined();
    // The first document kept its letters.
    expect(textOf(stored(a.id))).toEqual(['សួស្តី']);
  });

  it('switching saves the open document first, and its pending autosave cannot land in the next one', async () => {
    commit(letters('ក'));
    const a = projectStore.get().project.id;
    // The edit's autosave is still waiting when the next document opens.
    await createDocument('B');
    const b = projectStore.get().project.id;
    await new Promise(r => setTimeout(r, 700));
    expect(textOf(stored(a))).toEqual(['ក']);
    expect(stored(b)).toBeUndefined();
    expect(textOf(projectStore.get().project)).toEqual([]);
  });

  it('undo and redo never cross into another document', async () => {
    commit(letters('ក'));
    commit(letters('ខ'));
    await flushSave();
    const a = projectStore.get().project;
    await createDocument('B');
    undo(); redo();
    expect(textOf(projectStore.get().project)).toEqual([]);
    // Opening A again starts its history fresh, with A's last saved letters.
    expect(await switchProject(stored(a.id)!)).toBe(true);
    expect(textOf(projectStore.get().project)).toEqual(['ខ']);
    expect(projectStore.get().past).toEqual([]);
    // A history entry from another document is dropped, never restored over this one.
    projectStore.patch({ past: [{ ...projectStore.get().project, id: 'other' }] });
    undo();
    expect(projectStore.get().project.id).toBe(a.id);
    expect(textOf(projectStore.get().project)).toEqual(['ខ']);
  });

  it('Save As makes an independent copy; editing the copy leaves the original alone', async () => {
    commit(letters('ក'));
    await flushSave();
    const original = projectStore.get().project.id;
    expect(await saveProjectAs('ចម្លង')).toBe(true);
    const copy = projectStore.get().project;
    expect(copy.id).not.toBe(original);
    expect(copy.name).toBe('ចម្លង');
    commit(letters('គ'));
    await flushSave();
    expect(textOf(stored(copy.id))).toEqual(['គ']);
    expect(textOf(stored(original))).toEqual(['ក']);
    // Undo in the copy reaches the copy's own earlier state, under the copy's id.
    undo();
    expect(projectStore.get().project.id).toBe(copy.id);
    await flushSave();
    expect(textOf(stored(original))).toEqual(['ក']);
  });

  it('Save writes a new document even before anything is on it', async () => {
    const id = projectStore.get().project.id;
    expect(projectStore.get().pristine).toBe(true);
    expect(await saveDocument()).toBe(true);
    expect(stored(id)).toBeDefined();
  });

  it('a save never overwrites what another tab saved; the operator can keep both', async () => {
    commit(letters('ក'));
    await flushSave();
    const id = projectStore.get().project.id;
    // Another tab saves its own version of the same document.
    await later();
    db.projects.set(id, { ...stored(id)!, name: 'other tab', updatedAt: new Date(Date.now() + 1000).toISOString() });
    commit(letters('ខ'));
    expect(await flushSave()).toBe(false);
    expect(projectStore.get().saveState).toBe('error');
    expect(projectStore.get().saveError).toBe('conflict');
    expect(stored(id)!.name).toBe('other tab');
    expect(textOf(stored(id))).toEqual(['ក']);
    // Keep mine as a copy: both versions exist.
    expect(await keepMineAsCopy()).toBe(true);
    const mine = projectStore.get().project.id;
    expect(mine).not.toBe(id);
    expect(textOf(stored(mine))).toEqual(['ខ']);
    expect(stored(id)!.name).toBe('other tab');
    expect(projectStore.get().saveState).toBe('saved');
  });

  it('a change made just before a settings window opens is saved at once; Cancel keeps it and drops only the window’s edits', async () => {
    commit(letters('ក'));
    const id = projectStore.get().project.id;
    // The window opens before the autosave delay has passed.
    beginTransaction();
    await later();
    expect(textOf(stored(id))).toEqual(['ក']);
    // An edit inside the window is provisional: it is not written, and Cancel takes it back.
    commit(letters('ខ'));
    await new Promise(r => setTimeout(r, 700));
    expect(textOf(stored(id))).toEqual(['ក']);
    rollbackTransaction();
    expect(textOf(projectStore.get().project)).toEqual(['ក']);
    expect(projectStore.get().saveState).toBe('saved');
    // Apply keeps the window's edit and saves it.
    beginTransaction();
    commit(letters('គ'));
    commitTransaction();
    await flushSave();
    expect(textOf(stored(id))).toEqual(['គ']);
  });

  it('work started in one document is recognised as stale once another is open', async () => {
    const token = sessionToken();
    expect(isCurrent(token)).toBe(true);
    await createDocument('B');
    expect(isCurrent(token)).toBe(false);
  });
});
