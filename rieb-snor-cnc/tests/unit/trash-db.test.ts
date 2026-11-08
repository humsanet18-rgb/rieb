import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { projectDatabase } from '../../src/services/db';
import { newProject } from '../../src/features/nesting/model';
import type { Project } from '../../src/types/project';

/**
 * The Trash in the real storage code, on an in-memory IndexedDB that behaves like the browser's: moving to the Trash,
 * restoring, deleting permanently and emptying, each one transaction, and what survives a new connection (a reload).
 */

let n = 0;
const fresh = () => projectDatabase(`trash-test-${++n}`);
const doc = (name: string, at = '2026-05-01T10:00:00.000Z'): Project => ({ ...newProject(name), updatedAt: at });

describe('moving to the Trash', () => {
  it('takes the project out of the list and keeps it whole in the Trash', async () => {
    const db = fresh(), a = doc('ក ឯកសារ'), b = doc('B');
    await db.saveProject(a); await db.saveProject(b);
    const r = await db.moveToTrash([a.id], '2026-06-01T00:00:00.000Z');
    expect(r).toEqual({ done: [a.id], missing: [] });
    expect((await db.listProjects()).map(s => s.id)).toEqual([b.id]);
    expect(await db.loadProject(a.id)).toBeUndefined();
    const trash = await db.listTrash();
    expect(trash).toHaveLength(1);
    expect(trash[0]).toMatchObject({ id: a.id, name: 'ក ឯកសារ', deletedAt: '2026-06-01T00:00:00.000Z' });
    const inv = await db.inventory();
    expect(inv.trashIds).toEqual([a.id]);
    expect(inv.projects.map(p => p.id)).toEqual([b.id]);
  });

  it('reports ids that are no longer stored instead of pretending they were moved', async () => {
    const db = fresh(), a = doc('A');
    await db.saveProject(a);
    const r = await db.moveToTrash([a.id, 'gone', a.id]);
    expect(r.done).toEqual([a.id]);
    expect(r.missing).toEqual(['gone']);
  });

  it('moves several projects in one go and lists the Trash newest first', async () => {
    const db = fresh(), list = ['A', 'B', 'C'].map(x => doc(x));
    for (const p of list) await db.saveProject(p);
    await db.moveToTrash([list[0].id], '2026-06-01T00:00:00.000Z');
    await db.moveToTrash([list[1].id, list[2].id], '2026-06-02T00:00:00.000Z');
    expect(await db.listProjects()).toEqual([]);
    const trash = await db.listTrash();
    expect(trash.map(t => t.name).slice(-1)).toEqual(['A']);
    expect(trash).toHaveLength(3);
  });

  it('survives a new connection, as after a reload', async () => {
    const name = `trash-reload-${++n}`, a = doc('A'), b = doc('B');
    const first = projectDatabase(name);
    await first.saveProject(a); await first.saveProject(b);
    await first.moveToTrash([a.id]);
    await first.close();
    const again = projectDatabase(name);
    expect((await again.listProjects()).map(s => s.id)).toEqual([b.id]);
    expect((await again.listTrash()).map(s => s.id)).toEqual([a.id]);
  });
});

describe('restoring', () => {
  it('puts the project back exactly as it was', async () => {
    const db = fresh(), a = doc('A');
    await db.saveProject(a);
    await db.moveToTrash([a.id]);
    const r = await db.restoreFromTrash([a.id], () => 'unused', x => x);
    expect(r).toEqual({ restored: [{ id: a.id, as: a.id }], missing: [] });
    expect(await db.loadProject(a.id)).toEqual(a);
    expect(await db.listTrash()).toEqual([]);
    expect((await db.listProjects()).map(s => s.id)).toEqual([a.id]);
  });

  it('never overwrites a project saved again under the same id: the Trash copy comes back as a copy', async () => {
    const db = fresh(), a = doc('A');
    await db.saveProject(a);
    await db.moveToTrash([a.id]);
    const newer = { ...a, name: 'A newer', updatedAt: '2026-07-01T00:00:00.000Z' };
    await db.saveProject(newer);
    const r = await db.restoreFromTrash([a.id], () => 'copy-id', x => `${x} (copy)`);
    expect(r.restored).toEqual([{ id: a.id, as: 'copy-id' }]);
    expect(await db.loadProject(a.id)).toEqual(newer);
    expect(await db.loadProject('copy-id')).toMatchObject({ name: 'A (copy)', updatedAt: a.updatedAt });
  });

  it('reports what is no longer in the Trash', async () => {
    const r = await fresh().restoreFromTrash(['nothing'], () => 'x', x => x);
    expect(r).toEqual({ restored: [], missing: ['nothing'] });
  });
});

describe('deleting permanently', () => {
  it('removes only what is in the Trash, never a project in the list', async () => {
    const db = fresh(), a = doc('A'), b = doc('B');
    await db.saveProject(a); await db.saveProject(b);
    await db.moveToTrash([a.id]);
    const r = await db.deleteForever([a.id, b.id]);
    expect(r).toEqual({ done: [a.id], missing: [b.id] });
    expect(await db.listTrash()).toEqual([]);
    expect(await db.loadProject(b.id)).toEqual(b);
    expect((await db.inventory()).trashIds).toEqual([]);
  });

  it('empties the Trash and says how many were in it', async () => {
    const db = fresh(), list = ['A', 'B', 'C'].map(x => doc(x));
    for (const p of list) await db.saveProject(p);
    await db.moveToTrash([list[0].id, list[1].id]);
    expect(await db.emptyTrash()).toBe(2);
    expect(await db.listTrash()).toEqual([]);
    expect((await db.inventory()).trashIds).toEqual([]);
    expect((await db.listProjects()).map(s => s.id)).toEqual([list[2].id]);
    expect(await db.emptyTrash()).toBe(0);
  });

  it('“delete all local data” clears the Trash too', async () => {
    const db = fresh(), a = doc('A');
    await db.saveProject(a);
    await db.moveToTrash([a.id]);
    await db.clearAll();
    expect(await db.listTrash()).toEqual([]);
    expect((await db.inventory()).trashIds).toEqual([]);
  });
});

describe('upgrading a database from before the Trash', () => {
  it('adds the Trash stores and keeps every project', async () => {
    const name = `trash-upgrade-${++n}`, a = doc('Old');
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open(name, 1);
      req.onupgradeneeded = () => {
        for (const s of ['projects', 'summaries', 'profiles']) req.result.createObjectStore(s, { keyPath: 'id' });
      };
      req.onsuccess = () => {
        const t = req.result.transaction(['projects', 'summaries'], 'readwrite');
        t.objectStore('projects').put(a);
        t.objectStore('summaries').put({ id: a.id, name: a.name, updatedAt: a.updatedAt, designs: 0, sheets: 0 });
        t.oncomplete = () => { req.result.close(); resolve(); };
        t.onerror = () => reject(t.error);
      };
      req.onerror = () => reject(req.error);
    });
    const db = projectDatabase(name);
    const inv = await db.inventory();
    expect(inv.stores.sort()).toEqual(['profiles', 'projects', 'summaries', 'trash', 'trashProjects']);
    expect(await db.loadProject(a.id)).toEqual(a);
    await db.moveToTrash([a.id]);
    expect((await db.listTrash()).map(t => t.name)).toEqual(['Old']);
  });

  it('says “blocked” while a tab on the older version holds the database, and upgrades once it closes', async () => {
    const name = `trash-blocked-${++n}`;
    // An older version of the app in another tab: version 1, and it never closes its connection when asked.
    const old = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(name, 1);
      req.onupgradeneeded = () => { for (const s of ['projects', 'summaries', 'profiles']) req.result.createObjectStore(s, { keyPath: 'id' }); };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const db = projectDatabase(name);
    await expect(db.listProjects()).rejects.toMatchObject({ reason: 'blocked' });
    old.close();
    // Once the old tab is gone, the next attempt opens a new connection and the upgrade goes through.
    await new Promise(r => setTimeout(r, 20));
    expect((await db.inventory()).stores).toContain('trash');
  });
});
