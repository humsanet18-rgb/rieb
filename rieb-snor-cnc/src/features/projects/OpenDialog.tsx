import { useEffect, useRef, useState } from 'react';
import { ProjectThumb } from '../../components/ProjectThumb';
import { createProject } from '../../app/actions';
import { tr, useT } from '../../app/i18n';
import { Icon } from '../../components/icons';
import { IconButton } from '../../components/ui';
import { Modal } from '../../components/modal';
import { deleteProject, listProjects, loadProject, saveProject, type ProjectSummary } from '../../services/db';
import { MAX_PROJECT_BYTES, parseProjectFile, ProjectFileError, readProject } from '../../services/project-io';
import { ask } from '../../stores/confirm-store';
import { flushSave, projectStore, switchProject } from '../../stores/project-store';
import type { Project } from '../../types/project';
import { useStore } from '../../stores/store';
import { go, toast, uiStore } from '../../stores/ui-store';
import { newId } from '../nesting/model';

/** A document opens where its work is: the page if it has drawings, else its pieces on the foam. */
export function openView(p: Project): void {
  const drawn = (p.document?.layers ?? []).some(l => l.items.length > 0);
  go(drawn || !p.designs.length ? 'design' : 'nest');
}

/** Opens one saved document and only that one. The open document is saved first. Resolves to false if it did not open. */
export async function openProject(id: string): Promise<boolean> {
  const current = projectStore.get().project;
  if (current.id === id) { openView(current); uiStore.patch({ dialog: null }); return true; }
  const stored = await loadProject(id);
  if (!stored) { toast(tr('open.missing'), true); return false; }
  const project = readProject(stored);
  if (!(await switchProject(project))) return false;
  openView(project);
  uiStore.patch({ dialog: null });
  return true;
}

/**
 * File → Open: every document saved on this device, newest first, with a search box. Opening one saves the open
 * document first and loads only the chosen one. Backups (.json) open as a new copy, so they never overwrite anything.
 */
export function OpenDialog() {
  const { t, lang } = useT();
  const [list, setList] = useState<ProjectSummary[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const currentId = useStore(projectStore, s => s.project.id);
  const refresh = () => listProjects().then(setList).catch(() => setList([]));
  useEffect(() => { void flushSave().then(refresh); }, []);
  const close = () => uiStore.patch({ dialog: null });

  const duplicate = async (id: string) => {
    const p = await loadProject(id);
    if (!p) return;
    const now = new Date().toISOString();
    await saveProject({ ...p, id: newId('project'), name: tr('open.copyOf', { name: p.name }), createdAt: now, updatedAt: now });
    await refresh();
  };
  const remove = async (s: ProjectSummary) => {
    if (!await ask({ title: tr('confirm.deleteProject'), body: tr('open.deleteConfirm', { name: s.name }), action: tr('confirm.delete'), danger: true })) return;
    await deleteProject(s.id);
    await refresh();
  };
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
  const shown = list?.filter(s => words.every(w => s.name.toLowerCase().includes(w))) ?? null;
  const date = (iso: string) => new Date(iso).toLocaleString(lang === 'km' ? 'km-KH' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <Modal size="center" wide title={t('open.title')} subtitle={t('open.local')} icon="open" testId="projects" onClose={close}
      footer={<div className="modal-foot-row">
        <button type="button" className="btn" onClick={() => input.current?.click()} data-testid="open-backup"><Icon name="upload" size={16} />{t('open.import')}</button>
        <span className="grow" />
        <button type="button" className="btn primary" onClick={() => void createProject().then(ok => { if (ok) close(); })} data-testid="open-new"><Icon name="new" size={16} />{t('open.newDoc')}</button>
      </div>}>
      <input ref={input} type="file" accept=".json,application/json" hidden data-testid="project-input"
        onChange={e => { const f = e.target.files?.[0]; if (f) void importBackup(f); e.target.value = ''; }} />
      <div className="open-search">
        <Icon name="zoom" size={16} />
        <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={t('open.search')} aria-label={t('open.search')} data-autofocus data-testid="open-search" />
      </div>
      {failed && <p className="notice bad" role="alert" data-testid="project-error">{t('open.badFile', { why: failed })}</p>}
      {shown === null && <p className="progress-note">…</p>}
      {list && !list.length && <p className="empty-note">{t('open.none')}</p>}
      {list && list.length > 0 && shown && !shown.length && <p className="empty-note" data-testid="open-nomatch">{t('open.noMatch', { q })}</p>}
      <ul className="project-list" data-testid="project-list">
        {shown?.map(s => (
          <li key={s.id} className={s.id === currentId ? 'on' : ''}>
            <button type="button" className="project-open" onClick={() => void openProject(s.id)} data-testid={`open-${s.id}`}>
              <ProjectThumb thumb={s.thumb} />
              <span>
                <b>{s.name}</b>
                <small>{t('open.summary', { designs: s.designs, sheets: s.sheets, date: date(s.updatedAt) })}</small>
              </span>
              {s.id === currentId && <span className="tag run">{t('start.current')}</span>}
            </button>
            <IconButton icon="copy" label={t('open.duplicate')} onClick={() => void duplicate(s.id)} />
            <IconButton icon="trash" label={t('open.delete')} disabled={s.id === currentId} onClick={() => void remove(s)} />
          </li>
        ))}
      </ul>
    </Modal>
  );
}
