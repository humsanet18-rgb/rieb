import { tr } from '../../app/i18n';
import { deleteForever, emptyTrash, moveToTrash, restoreFromTrash, StorageError, type ProjectSummary, type TrashSummary } from '../../services/db';
import { ask } from '../../stores/confirm-store';
import { openElsewhere, projectStore } from '../../stores/project-store';
import { Store } from '../../stores/store';
import { toast } from '../../stores/ui-store';
import { newId } from '../nesting/model';

/**
 * Deleting projects goes through the Trash: Delete moves a project there (after a confirmation naming it), Restore puts it
 * back, and only Delete permanently or Empty Trash, each with its own confirmation, removes saved work for good.
 *
 * Every outcome is reported from what storage actually did: success only after the transaction completed, failures with
 * the reason, and projects already gone (deleted in another tab) by name.
 */

/** True while storage is being written; the windows show it and disable their buttons. */
export const trashBusy = new Store<boolean>(false);

/** Bumps after every change, so lists on screen (Start, Open) reload. */
export const trashVersion = new Store<number>(0);

export type TrashOutcome = 'done' | 'cancelled' | 'refused' | 'failed' | 'busy';

/** One operation at a time, from its question to its last write: a second click meanwhile is ignored. */
let locked = false;

/** Marks storage as being written for the length of `p`. */
async function writing<T>(p: () => Promise<T>): Promise<T> {
  trashBusy.set(true);
  try { return await p(); } finally { trashBusy.set(false); }
}

const MAX_NAMES = 5;
/** Names for a confirmation or a message: all of them up to five, then "and N more". */
export function nameList(names: string[]): string {
  const quoted = names.map(n => `“${n}”`);
  if (quoted.length <= MAX_NAMES) return quoted.join(', ');
  return tr('trash.andMore', { names: quoted.slice(0, MAX_NAMES).join(', '), n: quoted.length - MAX_NAMES });
}

export function storageWhy(e: unknown): string {
  if (e instanceof StorageError) {
    if (e.reason === 'unavailable') return tr('trash.why.unavailable');
    if (e.reason === 'quota') return tr('trash.why.quota');
    if (e.reason === 'failed') return tr('trash.why.failed');
    if (e.reason === 'blocked') return tr('trash.why.blocked');
    return tr('trash.why.other', { detail: e.reason });
  }
  return tr('trash.why.other', { detail: e instanceof Error ? e.message : String(e) });
}

async function exclusive(work: () => Promise<TrashOutcome>): Promise<TrashOutcome> {
  if (locked) return 'busy';
  locked = true;
  try { return await work(); }
  finally {
    locked = false;
    trashVersion.set(v => v + 1);
  }
}

const namesOf = (list: { id: string; name: string }[], ids: string[]) => ids.map(id => list.find(s => s.id === id)?.name ?? id);

/**
 * Moves saved projects to the Trash after the operator confirms with their names. The open document is never moved
 * (its unsaved changes would be written back at once), nor a project another tab has open.
 */
export function trashProjects(list: ProjectSummary[]): Promise<TrashOutcome> {
  return exclusive(async () => {
    if (!list.length) return 'cancelled';
    const current = projectStore.get().project.id;
    const open = list.find(s => s.id === current);
    if (open) { toast(tr('trash.refused.current', { name: open.name }), true); return 'refused'; }
    for (const s of list) {
      if (await openElsewhere(s.id)) { toast(tr('trash.refused.elsewhere', { name: s.name }), true); return 'refused'; }
    }
    const one = list.length === 1;
    const yes = await ask({
      title: one ? tr('trash.ask.one.title') : tr('trash.ask.many.title', { n: list.length }),
      body: one ? tr('trash.ask.one.body', { name: list[0].name }) : tr('trash.ask.many.body', { names: nameList(list.map(s => s.name)) }),
      action: tr('trash.ask.action'), danger: true
    });
    if (!yes) return 'cancelled';
    // The open document may have changed while the question was up (another one opened from a second window).
    if (list.some(s => s.id === projectStore.get().project.id)) { toast(tr('trash.refused.current', { name: projectStore.get().project.name }), true); return 'refused'; }
    try {
      const r = await writing(() => moveToTrash(list.map(s => s.id)));
      report(r.done.length ? tr('trash.done.moved', { names: nameList(namesOf(list, r.done)) }) : null, r.missing.length ? namesOf(list, r.missing) : []);
      return r.done.length ? 'done' : 'failed';
    } catch (e) {
      toast(tr('trash.failed', { why: storageWhy(e) }), true);
      return 'failed';
    }
  });
}

function report(ok: string | null, missing: string[]): void {
  if (missing.length) toast((ok ? ok + ' ' : '') + tr('trash.missing', { names: nameList(missing) }), !ok);
  else if (ok) toast(ok);
}

/** Puts projects back in the project list. No confirmation: nothing is lost by restoring. */
export function restoreProjects(list: TrashSummary[]): Promise<TrashOutcome> {
  return exclusive(async () => {
    if (!list.length) return 'cancelled';
    try {
      const r = await writing(() => restoreFromTrash(list.map(s => s.id), () => newId('project'), name => tr('open.copyOf', { name })));
      const copies = r.restored.filter(x => x.as !== x.id);
      let msg = r.restored.length ? tr('trash.done.restored', { names: nameList(namesOf(list, r.restored.map(x => x.id))) }) : null;
      if (msg && copies.length) msg += ' ' + copies.map(c => tr('trash.done.restoredCopy', { name: namesOf(list, [c.id])[0] })).join(' ');
      report(msg, r.missing.length ? namesOf(list, r.missing) : []);
      return r.restored.length ? 'done' : 'failed';
    } catch (e) {
      toast(tr('trash.failedRestore', { why: storageWhy(e) }), true);
      return 'failed';
    }
  });
}

/** Deletes projects in the Trash for good, after a confirmation that says it cannot be undone. */
export function purgeProjects(list: TrashSummary[]): Promise<TrashOutcome> {
  return exclusive(async () => {
    if (!list.length) return 'cancelled';
    const one = list.length === 1;
    const yes = await ask({
      title: one ? tr('trash.forever.one.title') : tr('trash.forever.many.title', { n: list.length }),
      body: one ? tr('trash.forever.one.body', { name: list[0].name }) : tr('trash.forever.many.body', { names: nameList(list.map(s => s.name)) }),
      action: tr('trash.forever'), danger: true
    });
    if (!yes) return 'cancelled';
    try {
      const r = await writing(() => deleteForever(list.map(s => s.id)));
      report(r.done.length ? tr('trash.done.deleted', { names: nameList(namesOf(list, r.done)) }) : null, r.missing.length ? namesOf(list, r.missing) : []);
      return r.done.length ? 'done' : 'failed';
    } catch (e) {
      toast(tr('trash.failed', { why: storageWhy(e) }), true);
      return 'failed';
    }
  });
}

/** Empties the Trash after a confirmation giving the number of projects it holds. */
export function emptyTrashAll(count: number): Promise<TrashOutcome> {
  return exclusive(async () => {
    if (!count) return 'cancelled';
    const yes = await ask({ title: tr('trash.empty.title'), body: tr('trash.empty.body', { n: count }), action: tr('trash.empty'), danger: true });
    if (!yes) return 'cancelled';
    try {
      const n = await writing(() => emptyTrash());
      toast(tr('trash.done.emptied', { n }));
      return 'done';
    } catch (e) {
      toast(tr('trash.failed', { why: storageWhy(e) }), true);
      return 'failed';
    }
  });
}
