import { useEffect, useRef, useState, type KeyboardEvent as RKeyboardEvent } from 'react';
import { ProjectThumb } from '../../components/ProjectThumb';
import { createProject } from '../../app/actions';
import { tr, useT } from '../../app/i18n';
import { Icon, type IconName } from '../../components/icons';
import { IconButton } from '../../components/ui';
import { Modal, ModalTabs } from '../../components/modal';
import { listProjects, listTrash, loadProject, saveProject, type ProjectSummary, type TrashSummary } from '../../services/db';
import { MAX_PROJECT_BYTES, parseProjectFile, ProjectFileError, readProject } from '../../services/project-io';
import { flushSave, projectStore, switchProject } from '../../stores/project-store';
import type { Project } from '../../types/project';
import { useStore } from '../../stores/store';
import { go, toast, uiStore } from '../../stores/ui-store';
import { focusItem } from '../design/MenuBar';
import { newId } from '../nesting/model';
import { emptyTrashAll, purgeProjects, restoreProjects, storageWhy, trashBusy, trashProjects, trashVersion } from './trash';

/** A document opens where its work is: the page if it has drawings, else its pieces on the foam. */
export function openView(p: Project): void {
  const drawn = (p.document?.layers ?? []).some(l => l.items.length > 0);
  go(drawn || !p.designs.length ? 'design' : 'nest');
}

/**
 * Opens one saved document and only that one. The open document is saved first. Resolves to false if it did not open;
 * a project that cannot be read says why instead of failing silently.
 */
export async function openProject(id: string, name = ''): Promise<boolean> {
  try {
    const current = projectStore.get().project;
    if (current.id === id) { openView(current); uiStore.patch({ dialog: null }); return true; }
    const stored = await loadProject(id);
    if (!stored) { toast(tr('open.missing'), true); return false; }
    const project = readProject(stored);
    if (!(await switchProject(project))) return false;
    openView(project);
    uiStore.patch({ dialog: null });
    return true;
  } catch (e) {
    const why = e instanceof ProjectFileError ? e.field : storageWhy(e);
    toast(tr('open.failed', { name: name || id, why }), true);
    return false;
  }
}

/** Saves a copy of a stored project under a new id and name; the original is not touched. */
export async function duplicateProject(s: ProjectSummary): Promise<boolean> {
  try {
    const p = await loadProject(s.id);
    if (!p) { toast(tr('open.missing'), true); return false; }
    const now = new Date().toISOString(), name = tr('open.copyOf', { name: p.name });
    await saveProject({ ...p, id: newId('project'), name, createdAt: now, updatedAt: now });
    toast(tr('open.duplicated', { name }));
    return true;
  } catch (e) {
    toast(tr('open.duplicateFailed', { name: s.name, why: storageWhy(e) }), true);
    return false;
  }
}

interface MenuItem { id: string; label: string; icon: IconName; danger?: boolean; disabled?: boolean; run: () => void }

/** The right-click (or ⋯) menu of one row: arrow keys move, Esc closes and returns focus to where it was opened from. */
function RowMenu({ at, items, onClose }: { at: { x: number; y: number }; items: MenuItem[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    focusItem(ref.current, 'first');
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
    document.addEventListener('pointerdown', away, true);
    return () => document.removeEventListener('pointerdown', away, true);
  }, [onClose]);
  const onKey = (e: RKeyboardEvent) => {
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : e.key === 'Home' ? 'first' : e.key === 'End' ? 'last' : null;
    if (step !== null) { e.preventDefault(); e.stopPropagation(); focusItem(ref.current, step); }
    else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); onClose(); }
  };
  // Kept inside the window, so it never opens off screen on a phone.
  const left = Math.max(8, Math.min(at.x, window.innerWidth - 220)), top = Math.max(8, Math.min(at.y, window.innerHeight - 48 * items.length - 16));
  return (
    <div ref={ref} role="menu" className="menu-list row-menu" style={{ left, top }} onKeyDown={onKey} data-testid="row-menu">
      {items.map(m => (
        <button key={m.id} type="button" role="menuitem" tabIndex={-1} className={'menu-item' + (m.danger ? ' danger' : '')} disabled={m.disabled}
          onClick={() => { onClose(); m.run(); }} data-testid={`row-menu-${m.id}`}>
          <span className="menu-icon" aria-hidden="true"><Icon name={m.icon} size={16} /></span>
          <span className="menu-label">{m.label}</span>
        </button>
      ))}
    </div>
  );
}

type Tab = 'projects' | 'trash';

/**
 * File → Open: every document saved on this device, newest first, with a search box, and the Trash. Opening one saves
 * the open document first and loads only the chosen one. Backups (.json) open as a new copy, so they never overwrite
 * anything. Delete moves projects to the Trash; only the Trash deletes saved work for good.
 */
export function OpenDialog({ initial = 'projects' }: { initial?: Tab }) {
  const { t, lang } = useT();
  const [tab, setTab] = useState<Tab>(initial);
  const [list, setList] = useState<ProjectSummary[] | null>(null);
  const [trash, setTrash] = useState<TrashSummary[] | null>(null);
  const [loadFailed, setLoadFailed] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [menu, setMenu] = useState<{ id: string; x: number; y: number; from: HTMLElement | null } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const currentId = useStore(projectStore, s => s.project.id);
  const busy = useStore(trashBusy, s => s);
  const version = useStore(trashVersion, s => s);

  const refresh = async () => {
    try {
      const [a, b] = await Promise.all([listProjects(), listTrash()]);
      setList(a); setTrash(b); setLoadFailed(null);
      // A selection only ever holds what is still listed.
      setPicked(p => new Set([...p].filter(id => a.some(s => s.id === id) || b.some(s => s.id === id))));
    } catch (e) {
      setList(l => l ?? []); setTrash(x => x ?? []);
      setLoadFailed(storageWhy(e));
    }
  };
  useEffect(() => { void flushSave().then(refresh); }, [version]);
  const close = () => uiStore.patch({ dialog: null });
  const switchTab = (next: Tab) => { setTab(next); setPicked(new Set()); setMenu(null); };

  const importBackup = async (file: File) => {
    setFailed(null);
    try {
      if (file.size > MAX_PROJECT_BYTES) throw new ProjectFileError('file too large');
      const { project, profile } = parseProjectFile(await file.text());
      // An imported copy never overwrites what is already on this device.
      const copy = { ...project, id: newId('project') };
      await saveProject(copy);
      if (!(await switchProject(copy, { profile }))) { await refresh(); return; }
      openView(copy);
      close();
      toast(tr('toast.restored'));
    } catch (e) {
      setFailed(e instanceof ProjectFileError ? e.field : e instanceof Error ? e.message : String(e));
    }
  };

  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const match = (s: { name: string }) => words.every(w => s.name.toLowerCase().includes(w));
  const shown = list?.filter(match) ?? null;
  const shownTrash = trash?.filter(match) ?? null;
  const date = (iso: string) => new Date(iso).toLocaleString(lang === 'km' ? 'km-KH' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' });

  // Only what is shown can be selected; the open document never can.
  const selectable = tab === 'projects' ? (shown ?? []).filter(s => s.id !== currentId) : (shownTrash ?? []);
  const chosen = selectable.filter(s => picked.has(s.id));
  const allOn = selectable.length > 0 && chosen.length === selectable.length;
  const toggle = (id: string, on: boolean) => setPicked(p => { const n = new Set(p); if (on) n.add(id); else n.delete(id); return n; });
  const selectAll = (on: boolean) => setPicked(on ? new Set(selectable.map(s => s.id)) : new Set());

  const del = (rows: ProjectSummary[]) => void trashProjects(rows).then(o => { if (o === 'done') setPicked(new Set()); });
  const restore = (rows: TrashSummary[]) => void restoreProjects(rows).then(o => { if (o === 'done') setPicked(new Set()); });
  const purge = (rows: TrashSummary[]) => void purgeProjects(rows).then(o => { if (o === 'done') setPicked(new Set()); });

  const openMenu = (id: string, x: number, y: number, from: HTMLElement | null) => setMenu({ id, x, y, from });
  const closeMenu = () => { const from = menu?.from; setMenu(null); requestAnimationFrame(() => from?.focus()); };
  const menuItems = (): MenuItem[] => {
    if (!menu) return [];
    if (tab === 'projects') {
      const s = list?.find(x => x.id === menu.id);
      if (!s) return [];
      const current = s.id === currentId;
      return [
        { id: 'open', label: t('trash.open'), icon: 'open', run: () => void openProject(s.id, s.name) },
        { id: 'duplicate', label: t('trash.duplicate'), icon: 'copy', disabled: busy, run: () => void duplicateProject(s).then(refresh) },
        { id: 'delete', label: t('trash.delete'), icon: 'trash', danger: true, disabled: current || busy, run: () => del([s]) }
      ];
    }
    const s = trash?.find(x => x.id === menu.id);
    if (!s) return [];
    return [
      { id: 'restore', label: t('trash.restore'), icon: 'undo', disabled: busy, run: () => restore([s]) },
      { id: 'forever', label: t('trash.forever'), icon: 'trash', danger: true, disabled: busy, run: () => purge([s]) }
    ];
  };

  const head = (
    <div className="open-tools" data-testid="open-tools">
      <label className="check select-all">
        <input type="checkbox" checked={allOn} disabled={!selectable.length || busy} onChange={e => selectAll(e.target.checked)} data-testid="select-all" />
        <span>{t('trash.selectAll')}</span>
      </label>
      {chosen.length > 0 && <span className="tag" data-testid="selected-count">{t('trash.selected', { n: chosen.length })}</span>}
      <span className="grow" />
      {tab === 'projects' ? (
        <button type="button" className="btn small danger" disabled={!chosen.length || busy} onClick={() => del(chosen as ProjectSummary[])} data-testid="delete-selected">
          <Icon name="trash" size={16} />{t('trash.deleteSelected', { n: chosen.length })}
        </button>
      ) : (
        <>
          <button type="button" className="btn small" disabled={!chosen.length || busy} onClick={() => restore(chosen as TrashSummary[])} data-testid="restore-selected">
            <Icon name="undo" size={16} />{t('trash.restoreSelected', { n: chosen.length })}
          </button>
          <button type="button" className="btn small danger" disabled={!chosen.length || busy} onClick={() => purge(chosen as TrashSummary[])} data-testid="purge-selected">
            <Icon name="trash" size={16} />{t('trash.foreverSelected', { n: chosen.length })}
          </button>
          <button type="button" className="btn small danger solid" disabled={!trash?.length || busy} onClick={() => void emptyTrashAll(trash?.length ?? 0)} data-testid="empty-trash">
            <Icon name="trash" size={16} />{t('trash.empty')}
          </button>
        </>
      )}
    </div>
  );

  return (
    <Modal size="center" wide title={t('open.title')} subtitle={t('open.local')} icon="open" testId="projects" onClose={close}
      busy={busy ? t('trash.busy') : null}
      footer={<div className="modal-foot-row">
        <button type="button" className="btn" onClick={() => input.current?.click()} data-testid="open-backup"><Icon name="upload" size={16} />{t('open.import')}</button>
        <span className="grow" />
        <button type="button" className="btn primary" onClick={() => void createProject().then(ok => { if (ok) close(); })} data-testid="open-new"><Icon name="new" size={16} />{t('open.newDoc')}</button>
      </div>}>
      <input ref={input} type="file" accept=".json,application/json" hidden data-testid="project-input"
        onChange={e => { const f = e.target.files?.[0]; if (f) void importBackup(f); e.target.value = ''; }} />
      <ModalTabs<Tab> label={t('trash.tabs')} active={tab} onChange={switchTab} tabs={[
        { id: 'projects', label: t('trash.tab.projects'), icon: 'open' },
        { id: 'trash', label: t('trash.tab.trash', { n: trash?.length ?? 0 }), icon: 'trash' }
      ]} />
      <div className="open-search">
        <Icon name="zoom" size={16} />
        <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={t('open.search')} aria-label={t('open.search')} data-autofocus data-testid="open-search" />
      </div>
      {failed && <p className="notice bad" role="alert" data-testid="project-error">{t('open.badFile', { why: failed })}</p>}
      {loadFailed && <p className="notice bad" role="alert" data-testid="open-load-error">{loadFailed}</p>}
      {busy && <p className="progress-note" role="status" data-testid="trash-busy">{t('trash.busy')}</p>}
      {head}

      {tab === 'projects' ? (
        <>
          {shown === null && <p className="progress-note">…</p>}
          {list && !list.length && <p className="empty-note" data-testid="open-empty">{t('open.none')}</p>}
          {list && list.length > 0 && shown && !shown.length && <p className="empty-note" data-testid="open-nomatch">{t('open.noMatch', { q })}</p>}
          <ul className="project-list" data-testid="project-list" aria-busy={busy || undefined}>
            {shown?.map(s => {
              const current = s.id === currentId;
              return (
                <li key={s.id} className={current ? 'on' : ''} data-testid={`project-row-${s.id}`}
                  onContextMenu={e => { e.preventDefault(); openMenu(s.id, e.clientX, e.clientY, e.target instanceof HTMLElement ? e.target : null); }}>
                  <input type="checkbox" className="row-check" checked={picked.has(s.id)} disabled={current || busy} aria-label={t('trash.select', { name: s.name })}
                    onChange={e => toggle(s.id, e.target.checked)} data-testid={`pick-${s.id}`} />
                  <button type="button" className="project-open" onClick={() => void openProject(s.id, s.name)} data-testid={`open-${s.id}`}>
                    <ProjectThumb thumb={s.thumb} />
                    <span>
                      <b>{s.name}</b>
                      <small>{t('open.summary', { designs: s.designs, sheets: s.sheets, date: date(s.updatedAt) })}</small>
                    </span>
                    {current && <span className="tag run">{t('start.current')}</span>}
                  </button>
                  <IconButton icon="copy" label={t('open.duplicate')} disabled={busy} onClick={() => void duplicateProject(s).then(refresh)} testId={`duplicate-${s.id}`} />
                  <button type="button" className="btn small danger row-delete" disabled={current || busy} onClick={() => del([s])}
                    aria-label={t('trash.deleteNamed', { name: s.name })} data-tip={current ? t('trash.currentLocked') : t('trash.deleteNamed', { name: s.name })} data-testid={`delete-${s.id}`}>
                    <Icon name="trash" size={16} /><span className="row-delete-text">{t('trash.delete')}</span>
                  </button>
                  <button type="button" className="icon-btn" aria-label={t('trash.more', { name: s.name })} data-tip={t('trash.more', { name: s.name })} aria-haspopup="menu"
                    onClick={e => { const b = e.currentTarget.getBoundingClientRect(); openMenu(s.id, b.right - 200, b.bottom + 4, e.currentTarget); }} data-testid={`more-${s.id}`}>
                    <Icon name="more" />
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <>
          <p className="hint" data-testid="trash-hint">{t('trash.hint')}</p>
          {shownTrash === null && <p className="progress-note">…</p>}
          {trash && !trash.length && <p className="empty-note" data-testid="trash-empty">{t('trash.none')}</p>}
          {trash && trash.length > 0 && shownTrash && !shownTrash.length && <p className="empty-note">{t('open.noMatch', { q })}</p>}
          <ul className="project-list trash-list" data-testid="trash-list" aria-busy={busy || undefined}>
            {shownTrash?.map(s => (
              <li key={s.id} data-testid={`trash-row-${s.id}`}
                onContextMenu={e => { e.preventDefault(); openMenu(s.id, e.clientX, e.clientY, e.target instanceof HTMLElement ? e.target : null); }}>
                <input type="checkbox" className="row-check" checked={picked.has(s.id)} disabled={busy} aria-label={t('trash.select', { name: s.name })}
                  onChange={e => toggle(s.id, e.target.checked)} data-testid={`pick-${s.id}`} />
                <span className="project-open trash-item">
                  <ProjectThumb thumb={s.thumb} />
                  <span>
                    <b>{s.name}</b>
                    <small>{t('trash.deletedOn', { date: date(s.deletedAt) })} · {t('open.summary', { designs: s.designs, sheets: s.sheets, date: date(s.updatedAt) })}</small>
                  </span>
                </span>
                <button type="button" className="btn small" disabled={busy} onClick={() => restore([s])} aria-label={t('trash.restoreNamed', { name: s.name })} data-testid={`restore-${s.id}`}>
                  <Icon name="undo" size={16} /><span className="row-delete-text">{t('trash.restore')}</span>
                </button>
                <button type="button" className="btn small danger" disabled={busy} onClick={() => purge([s])} aria-label={t('trash.foreverNamed', { name: s.name })} data-testid={`purge-${s.id}`}>
                  <Icon name="trash" size={16} /><span className="row-delete-text">{t('trash.forever')}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {menu && <RowMenu at={menu} items={menuItems()} onClose={closeMenu} />}
    </Modal>
  );
}
