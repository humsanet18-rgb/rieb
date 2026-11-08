import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProjectSummary, TrashSummary } from '../../src/services/db';

/**
 * The Delete workflow above storage: it asks first and names the projects, refuses the open document and one open in
 * another tab, ignores a second click while busy, and reports success only after storage confirmed it.
 */
const db = vi.hoisted(() => ({
  moveToTrash: vi.fn(), restoreFromTrash: vi.fn(), deleteForever: vi.fn(), emptyTrash: vi.fn()
}));
vi.mock('../../src/services/db', async importOriginal => ({ ...(await importOriginal<typeof import('../../src/services/db')>()), ...db }));
const tabs = vi.hoisted(() => ({ elsewhere: new Set<string>() }));
vi.mock('../../src/stores/project-store', async importOriginal => ({
  ...(await importOriginal<typeof import('../../src/stores/project-store')>()),
  openElsewhere: vi.fn(async (id: string) => tabs.elsewhere.has(id))
}));

const { trashProjects, restoreProjects, purgeProjects, emptyTrashAll, trashBusy } = await import('../../src/features/projects/trash');
const { confirmStore, answer } = await import('../../src/stores/confirm-store');
const { uiStore } = await import('../../src/stores/ui-store');
const { projectStore } = await import('../../src/stores/project-store');
const { StorageError } = await import('../../src/services/db');

const row = (id: string, name: string): ProjectSummary => ({ id, name, updatedAt: '2026-05-01T00:00:00.000Z', designs: 1, sheets: 0 });
const trashed = (id: string, name: string): TrashSummary => ({ ...row(id, name), deletedAt: '2026-06-01T00:00:00.000Z' });
const tick = () => new Promise(r => setTimeout(r, 0));

/** Waits for the confirmation, returns what it asked, and answers it. */
async function reply(yes: boolean) {
  for (let i = 0; i < 50 && !confirmStore.get(); i++) await tick();
  const q = confirmStore.get();
  answer(yes);
  return q;
}
const toastText = () => uiStore.get().toast;

beforeEach(() => {
  Object.values(db).forEach(f => f.mockReset());
  tabs.elsewhere.clear();
  uiStore.patch({ lang: 'en', toast: null });
});

describe('moving projects to the Trash', () => {
  it('asks first, naming the project, and reports success only after storage did it', async () => {
    let finish: (v: unknown) => void = () => {};
    db.moveToTrash.mockReturnValue(new Promise(r => { finish = r; }));
    const done = trashProjects([row('a', 'ផ្ទាំងហាង A')]);
    const q = await reply(true);
    expect(q?.title).toBe('Move to Trash?');
    expect(q?.body).toContain('“ផ្ទាំងហាង A”');
    expect(q?.body).toMatch(/saved work/);
    expect(q?.danger).toBe(true);
    await tick();
    expect(db.moveToTrash).toHaveBeenCalledWith(['a']);
    expect(trashBusy.get()).toBe(true);
    expect(toastText()).toBeNull();
    finish({ done: ['a'], missing: [] });
    expect(await done).toBe('done');
    expect(trashBusy.get()).toBe(false);
    expect(toastText()).toMatchObject({ bad: false });
    expect(toastText()?.text).toContain('“ផ្ទាំងហាង A”');
  });

  it('does nothing when the operator cancels', async () => {
    const done = trashProjects([row('a', 'A')]);
    await reply(false);
    expect(await done).toBe('cancelled');
    expect(db.moveToTrash).not.toHaveBeenCalled();
  });

  it('lists every name when several are deleted', async () => {
    db.moveToTrash.mockResolvedValue({ done: ['a', 'b', 'c'], missing: [] });
    const done = trashProjects([row('a', 'A'), row('b', 'B'), row('c', 'C')]);
    const q = await reply(true);
    expect(q?.title).toBe('Move 3 projects to Trash?');
    expect(q?.body).toContain('“A”, “B”, “C”');
    expect(await done).toBe('done');
  });

  it('never deletes the open document', async () => {
    const current = projectStore.get().project;
    expect(await trashProjects([row(current.id, current.name)])).toBe('refused');
    expect(confirmStore.get()).toBeNull();
    expect(db.moveToTrash).not.toHaveBeenCalled();
    expect(toastText()).toMatchObject({ bad: true });
  });

  it('refuses a project another tab has open, since that tab would save it again', async () => {
    tabs.elsewhere.add('a');
    expect(await trashProjects([row('a', 'A')])).toBe('refused');
    expect(db.moveToTrash).not.toHaveBeenCalled();
    expect(toastText()?.text).toContain('open in another tab');
  });

  it('says nothing was deleted when storage fails', async () => {
    db.moveToTrash.mockRejectedValue(new StorageError('quota'));
    const done = trashProjects([row('a', 'A')]);
    await reply(true);
    expect(await done).toBe('failed');
    expect(toastText()).toMatchObject({ bad: true });
    expect(toastText()?.text).toMatch(/^Nothing was deleted: browser storage is full/);
    expect(trashBusy.get()).toBe(false);
  });

  it('names projects that were already gone instead of claiming them', async () => {
    db.moveToTrash.mockResolvedValue({ done: [], missing: ['a'] });
    const done = trashProjects([row('a', 'A')]);
    await reply(true);
    expect(await done).toBe('failed');
    expect(toastText()).toMatchObject({ bad: true });
    expect(toastText()?.text).toContain('Already gone');
  });

  it('ignores a second click while the first is still going', async () => {
    db.moveToTrash.mockResolvedValue({ done: ['a'], missing: [] });
    const first = trashProjects([row('a', 'A')]);
    expect(await trashProjects([row('a', 'A')])).toBe('busy');
    await reply(true);
    expect(await first).toBe('done');
    expect(db.moveToTrash).toHaveBeenCalledTimes(1);
  });
});

describe('restoring and deleting permanently', () => {
  it('restores without asking and says when a copy was made', async () => {
    db.restoreFromTrash.mockResolvedValue({ restored: [{ id: 'a', as: 'a2' }], missing: [] });
    expect(await restoreProjects([trashed('a', 'A')])).toBe('done');
    expect(confirmStore.get()).toBeNull();
    expect(toastText()?.text).toContain('came back as a copy');
  });

  it('asks before deleting permanently and says it cannot be undone', async () => {
    db.deleteForever.mockResolvedValue({ done: ['a'], missing: [] });
    const done = purgeProjects([trashed('a', 'A')]);
    const q = await reply(true);
    expect(q?.title).toBe('Delete permanently?');
    expect(q?.body).toContain('“A”');
    expect(q?.body).toContain('cannot be undone');
    expect(await done).toBe('done');
    expect(db.deleteForever).toHaveBeenCalledWith(['a']);
  });

  it('keeps the Trash when the permanent delete is cancelled', async () => {
    const done = purgeProjects([trashed('a', 'A')]);
    await reply(false);
    expect(await done).toBe('cancelled');
    expect(db.deleteForever).not.toHaveBeenCalled();
  });

  it('empties the Trash only after confirming the count', async () => {
    db.emptyTrash.mockResolvedValue(4);
    const done = emptyTrashAll(4);
    const q = await reply(true);
    expect(q?.body).toContain('All 4 projects');
    expect(await done).toBe('done');
    expect(toastText()?.text).toContain('4 projects deleted');
  });

  it('reports a failed permanent delete as failed', async () => {
    db.emptyTrash.mockRejectedValue(new StorageError('failed'));
    const done = emptyTrashAll(2);
    await reply(true);
    expect(await done).toBe('failed');
    expect(toastText()).toMatchObject({ bad: true });
  });
});
