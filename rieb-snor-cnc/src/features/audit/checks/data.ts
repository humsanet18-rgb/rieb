import { inventory, loadProject, projectDatabase, STORES } from '../../../services/db';
import { parseProjectFile, readProfile, readProject, toProjectFile } from '../../../services/project-io';
import { activeProfile, lastProjectId, projectStore } from '../../../stores/project-store';
import { validateProfile } from '../../../engines/toolpath-engine/validate';
import { hasTypedRows } from '../../text/batch-store';
import { defaultProfile, newProject } from '../../nesting/model';
import type { CheckDef } from '../types';
import { fail, info, pass, plural, skip, time, warn } from './util';

const MB = 1024 * 1024;
const SCRATCH = 'rieb-snor-cnc-audit-selftest';

/** Deletes the audit's throwaway database; resolves either way. */
function dropScratch(): Promise<void> {
  return new Promise(resolve => {
    try {
      const req = indexedDB.deleteDatabase(SCRATCH);
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    } catch { resolve(); }
  });
}

export const dataChecks: CheckDef[] = [
  {
    id: 'data.storage', category: 'data', kind: 'auto', title: 'audit.c.storage', severity: 'critical', component: 'src/services/db.ts (IndexedDB "rieb-snor-cnc")',
    explain: 'Projects, machine profiles and the Trash are kept in this browser’s IndexedDB. This opens it and checks that every store exists.',
    recommend: 'If storage is unavailable, the browser is blocking site data (private window, strict settings): nothing is saved. Allow site data for this app.',
    run: async () => {
      const inv = await inventory();
      const missing = STORES.filter(s => !inv.stores.includes(s));
      const ev = [`Stores: ${inv.stores.join(', ')}`, `Projects: ${inv.projects.length}`, `In Trash: ${inv.trash.length}`, `Machine profiles: ${inv.profiles.length}`];
      return missing.length ? fail(`Storage opened but stores are missing: ${missing.join(', ')}.`, ev) : pass(`Storage works: ${plural(inv.projects.length, 'project')}, ${inv.trash.length} in Trash, ${plural(inv.profiles.length, 'machine profile')}.`, ev);
    }
  },
  {
    id: 'data.index', category: 'data', kind: 'auto', title: 'audit.c.index', severity: 'medium', component: 'src/services/db.ts (projects, summaries, trash)',
    explain: 'Each project is stored twice: the full project, and a small entry for the project list. Trash entries likewise. A project without its entry is invisible in File → Open; an entry without its project cannot be opened.',
    recommend: 'Open each affected project (or restore it from Trash) and save it again; export a backup first.',
    run: async () => {
      const inv = await inventory();
      const p = new Set(inv.projects.map(x => x.id)), s = new Set(inv.summaries.map(x => x.id)), t = new Set(inv.trash.map(x => x.id)), tp = new Set(inv.trashIds);
      const name = (id: string) => inv.projects.find(x => x.id === id)?.name ?? inv.summaries.find(x => x.id === id)?.name ?? inv.trash.find(x => x.id === id)?.name ?? id;
      const ev: string[] = [];
      for (const id of p) if (!s.has(id)) ev.push(`“${name(id)}”: stored but not in the project list`);
      for (const id of s) if (!p.has(id)) ev.push(`“${name(id)}”: listed but the project itself is missing`);
      for (const id of t) if (!tp.has(id)) ev.push(`“${name(id)}”: in Trash list but its saved work is missing`);
      for (const id of tp) if (!t.has(id)) ev.push(`“${name(id)}”: saved work in Trash without a Trash entry`);
      for (const id of t) if (p.has(id)) ev.push(`“${name(id)}”: both in the project list and in Trash (saved again by another tab after deletion)`);
      return ev.length ? fail(`${plural(ev.length, 'inconsistency', 'inconsistencies')} between projects, the list and the Trash.`, ev)
        : pass(`All ${plural(p.size, 'project')} and ${t.size} Trash entries are complete and consistent.`);
    }
  },
  {
    id: 'data.readable', category: 'data', kind: 'auto', title: 'audit.c.readable', severity: 'high', component: 'src/services/project-io.ts',
    explain: 'Every stored project is read with the same strict reader that opens it, then written as a backup file and read back. A project that fails here cannot be opened, or its backup cannot be restored.',
    recommend: 'Export what can be exported now. A project over the size limits must be split into smaller documents.',
    timeout: 60000,
    run: async ctx => {
      const inv = await inventory(), profile = inv.profiles[0] ?? defaultProfile(), ev: string[] = [];
      let ok = 0, bytes = 0, biggest = { name: '', size: 0 };
      for (const raw of inv.projects) {
        if (ctx.cancelled()) break;
        const name = (raw as { name?: string }).name ?? '(no name)';
        try {
          const p = readProject(raw);
          const file = toProjectFile(p, profile);
          bytes += file.length;
          if (file.length > biggest.size) biggest = { name, size: file.length };
          parseProjectFile(file);
          ok++;
        } catch (e) { ev.push(`“${name}”: ${e instanceof Error ? e.message : String(e)}`); }
      }
      ev.push(`Total backup size: ${(bytes / MB).toFixed(2)} MB${biggest.name ? `; largest “${biggest.name}” ${(biggest.size / MB).toFixed(2)} MB` : ''}`);
      return ev.length > 1 ? fail(`${plural(ev.length - 1, 'project')} cannot be read or round-tripped through a backup file.`, ev)
        : pass(inv.projects.length ? `All ${plural(ok, 'project')} open and survive a backup round trip.` : 'No projects are stored yet.', ev);
    }
  },
  {
    id: 'data.current', category: 'data', kind: 'auto', title: 'audit.c.current', severity: 'high', component: 'src/stores/project-store.ts',
    explain: 'Whether the open document’s latest version is the one in storage, compared directly with the stored copy, and whether a refresh would reopen it.',
    recommend: 'If it is not saved, press Ctrl+S. If saving fails, File → Export backup keeps the work as a file.',
    run: async () => {
      const s = projectStore.get(), p = s.project;
      const ev = [`Document: “${p.name}”`, `Status: ${s.saveState}${s.saveError ? ` (${s.saveError})` : ''}${s.pristine ? ', new and empty' : ''}`, `Changed: ${time(p.updatedAt)}`];
      if (s.pristine) return pass('The open document is new and empty; there is nothing to save yet.', ev);
      if (s.saveState === 'error') return fail(`The open document is not saved: ${s.saveError ?? 'error'}.`, ev);
      const stored = await loadProject(p.id);
      ev.push(`Stored copy: ${stored ? time(stored.updatedAt) : 'none'}`, `Reopens after refresh: ${lastProjectId() === p.id ? 'yes' : 'no'}`);
      if (!stored) return fail('The open document is not in storage.', ev);
      if (stored.updatedAt !== p.updatedAt) return s.saveState === 'saving' ? warn('A save is pending: the last change is not stored yet.', ev) : fail('The stored copy is older than what is on screen.', ev);
      if (lastProjectId() !== p.id) return warn('Saved, but a refresh would not reopen this document.', ev);
      return pass('The open document is saved exactly as shown and a refresh reopens it.', ev);
    }
  },
  {
    id: 'data.drafts', category: 'data', kind: 'auto', title: 'audit.c.drafts', severity: 'medium', component: 'src/features/text/batch-store.ts',
    explain: 'Rows typed in the Khmer text window are kept only while the page is open; they are not part of the project file. The browser asks before leaving while there are any.',
    recommend: 'Add the rows to the page (Add all) before closing the tab, or keep the text somewhere else.',
    run: async () => hasTypedRows()
      ? warn('There are typed rows in the Khmer text window that are not stored anywhere. A refresh or a closed tab loses them.')
      : pass('No typed rows are waiting in the Khmer text window.')
  },
  {
    id: 'data.quota', category: 'data', kind: 'auto', title: 'audit.c.quota', severity: 'medium', component: 'Browser storage (navigator.storage)',
    explain: 'How full this browser’s storage for the app is, and whether the browser may clear it by itself when the disk is short of space.',
    recommend: 'Export backups regularly. If storage is not persistent, installing the app (Add to Home screen / Install) usually makes the browser keep it.',
    run: async () => {
      if (!navigator.storage?.estimate) return skip('This browser does not report storage use.');
      const e = await navigator.storage.estimate(), persisted = navigator.storage.persisted ? await navigator.storage.persisted() : null;
      const used = e.usage ?? 0, quota = e.quota ?? 0, share = quota ? used / quota : 0;
      const ev = [`Used ${(used / MB).toFixed(1)} MB of ${(quota / MB).toFixed(0)} MB (${(share * 100).toFixed(1)} %)`, `Persistent: ${persisted === null ? 'unknown' : persisted ? 'yes' : 'no'}`];
      if (share > 0.9) return fail('Storage is over 90 % full; the next save may fail.', ev);
      if (share > 0.8) return warn('Storage is over 80 % full.', ev);
      if (persisted === false) return warn('The browser may clear this app’s data under storage pressure (storage is not persistent).', ev);
      return pass(`Storage ${(share * 100).toFixed(1)} % full${persisted ? ' and persistent' : ''}.`, ev);
    }
  },
  {
    id: 'data.profiles', category: 'data', kind: 'auto', title: 'audit.c.profiles', severity: 'medium', component: 'src/services/db.ts (profiles)',
    explain: 'The stored machine profiles are read with the strict reader and checked for valid feed, heat and name; the open document’s profile must exist (otherwise the first profile is used silently).',
    recommend: 'Open the Machine window, fix or recreate the profile named in the evidence, and choose it for this document.',
    run: async () => {
      const inv = await inventory(), ev: string[] = [];
      for (const raw of inv.profiles) {
        try {
          const p = readProfile(raw), issues = validateProfile(p, []);
          ev.push(`${issues.length ? '✗' : '✓'} “${p.name}”: F${p.feed} S${p.power}${p.m5 ? ' M5' : ''}${issues.length ? ` — ${issues.map(i => i.code).join(', ')}` : ''}`);
        } catch (e) { ev.push(`✗ unreadable profile: ${e instanceof Error ? e.message : String(e)}`); }
      }
      const s = projectStore.get(), wanted = s.project.profileId, has = s.profiles.some(p => p.id === wanted);
      ev.push(`This document asks for profile “${wanted}”: ${has ? 'found' : `missing, “${activeProfile(s).name}” is used instead`}`);
      if (!inv.profiles.length) return fail('No machine profile is stored.', ev);
      const bad = ev.filter(l => l.startsWith('✗')).length;
      if (bad) return fail(`${plural(bad, 'machine profile')} cannot be used.`, ev);
      return has ? pass(`${plural(inv.profiles.length, 'machine profile')} stored and valid.`, ev) : warn('This document’s machine profile no longer exists; another one is used without asking.', ev);
    }
  },
  {
    id: 'data.trash', category: 'data', kind: 'auto', title: 'audit.c.trash', severity: 'low', component: 'src/features/projects/trash.ts',
    explain: 'Deleted projects wait in the Trash until deleted permanently. This lists how many and since when.',
    recommend: 'Empty the Trash from File → Trash… when you are sure the projects are not needed.',
    run: async () => {
      const inv = await inventory();
      if (!inv.trash.length) return info('The Trash is empty.');
      const oldest = [...inv.trash].sort((a, b) => a.deletedAt.localeCompare(b.deletedAt))[0];
      return info(`${plural(inv.trash.length, 'project')} in Trash; the oldest was deleted ${time(oldest.deletedAt)}.`, inv.trash.map(t => `“${t.name}” deleted ${time(t.deletedAt)}`));
    }
  },
  {
    id: 'data.selftest', category: 'data', kind: 'auto', title: 'audit.c.selftest', severity: 'critical', component: 'src/services/db.ts (all operations)',
    explain: 'Runs the app’s real storage code against a separate, throwaway database (never the real one): save, load, list, duplicate, move to Trash, restore, delete permanently, empty Trash, and a save conflict between two tabs. The throwaway database is deleted afterwards.',
    recommend: 'A failure here means saving or deleting is not reliable in this browser; do not rely on it until fixed, and export backups.',
    timeout: 30000,
    run: async () => {
      if (typeof indexedDB === 'undefined') return fail('This browser has no IndexedDB.');
      await dropScratch();
      const db = projectDatabase(SCRATCH), ev: string[] = [];
      const step = (ok: boolean, what: string) => { ev.push(`${ok ? '✓' : '✗'} ${what}`); if (!ok) throw new Error(what); };
      try {
        const a = { ...newProject('Audit A ក'), updatedAt: '2026-01-01T00:00:00.000Z' }, b = newProject('Audit B');
        await db.saveProject(a); await db.saveProject(b);
        const back = await db.loadProject(a.id);
        step(back?.name === a.name && back.updatedAt === a.updatedAt, 'save and load give back the same project');
        step((await db.listProjects()).length === 2, 'both projects are listed');
        const copy = { ...a, id: `${a.id}-copy`, name: 'Audit A copy' };
        await db.saveProject(copy);
        step((await db.listProjects()).length === 3 && (await db.loadProject(a.id))?.name === a.name, 'duplicate adds a copy and leaves the original');
        const moved = await db.moveToTrash([a.id, 'not-there']);
        step(moved.done.join() === a.id && moved.missing.join() === 'not-there', 'move to Trash reports what moved and what was missing');
        step(!(await db.listProjects()).some(s => s.id === a.id) && (await db.listTrash()).some(s => s.id === a.id) && !(await db.loadProject(a.id)), 'a trashed project leaves the list and is kept in Trash');
        const restored = await db.restoreFromTrash([a.id], () => 'x', n => n);
        step(restored.restored[0]?.as === a.id && (await db.loadProject(a.id))?.updatedAt === a.updatedAt && !(await db.listTrash()).length, 'restore puts it back unchanged');
        await db.saveProject({ ...b });
        await db.moveToTrash([b.id]);
        await db.saveProject({ ...b, updatedAt: new Date(Date.now() + 1000).toISOString() });
        const again = await db.restoreFromTrash([b.id], () => `${b.id}-restored`, n => `${n} (copy)`);
        step(again.restored[0]?.as === `${b.id}-restored` && !!(await db.loadProject(b.id)), 'restore never overwrites a project saved again meanwhile');
        await db.moveToTrash([copy.id]);
        const gone = await db.deleteForever([copy.id]);
        step(gone.done.join() === copy.id && !(await db.listTrash()).length && !(await db.loadProject(copy.id)), 'delete permanently removes it');
        await db.moveToTrash([a.id]);
        step((await db.emptyTrash()) === 1 && !(await db.listTrash()).length, 'empty Trash removes everything in it');
        let conflict = false;
        try { await db.saveProjectChecked({ ...b, updatedAt: new Date().toISOString() }, '1999-01-01T00:00:00.000Z'); } catch (e) { conflict = (e as { reason?: string }).reason === 'conflict'; }
        step(conflict, 'a save over a newer copy from another tab is refused');
        return pass('Every storage operation behaved correctly on the throwaway database.', ev);
      } catch (e) {
        return fail(`A storage operation went wrong: ${e instanceof Error ? e.message : String(e)}.`, ev);
      } finally {
        await db.close();
        await dropScratch();
      }
    }
  }
];
