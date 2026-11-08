import { useEffect, useRef, useState } from 'react';
import { Icon } from '../components/icons';
import { IconButton } from '../components/ui';
import { projectStore, redo, renameProject, undo } from '../stores/project-store';
import { useStore } from '../stores/store';
import { go, goView, savePrefs, togglePanel, uiStore, viewOf, type View } from '../stores/ui-store';
import { designStore } from '../features/design/design-store';
import { MenuBar } from '../features/design/MenuBar';
import { saveNow } from './actions';
import { useT, type Key } from './i18n';

/** The document's name. It is changed when the field is left or Enter is pressed, as one undo step; Esc puts it back. */
function DocName() {
  const { t } = useT();
  const name = useStore(projectStore, s => s.project.name);
  const [draft, setDraft] = useState<string | null>(null);
  const done = () => { if (draft !== null) renameProject(draft); setDraft(null); };
  return (
    <input className="doc-name" value={draft ?? name} aria-label={t('shell.docName')} title={draft ?? name} maxLength={120} spellCheck={false} data-testid="project-name"
      onFocus={e => e.currentTarget.select()} onChange={e => setDraft(e.target.value)} onBlur={done}
      onKeyDown={e => {
        if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); }
        else if (e.key === 'Escape') { e.preventDefault(); setDraft(null); requestAnimationFrame(() => (e.target as HTMLInputElement).blur()); }
      }} />
  );
}

/** Saved, saving, not saved yet (a new empty document), or not saved and why. Clicking it saves now. */
function SaveState() {
  const { t } = useT();
  const state = useStore(projectStore, s => s.saveState), error = useStore(projectStore, s => s.saveError), pristine = useStore(projectStore, s => s.pristine);
  const kind = state === 'error' ? (error === 'conflict' ? 'conflict' : 'error') : pristine ? 'new' : state;
  const label = t(`shell.save.${kind}` as Key);
  const tip = kind === 'error' ? t(error === 'quota' ? 'save.error.quota' : error === 'blocked' ? 'save.error.blocked' : 'save.error.other')
    : kind === 'conflict' ? t('shell.conflict.title') : kind === 'new' ? t('shell.save.new.tip') : t('shell.save.saved.tip');
  return (
    <button type="button" className={'save-state ' + kind} role="status" onClick={() => void saveNow()} data-tip={tip} data-keys="Ctrl+S"
      aria-label={`${label}. ${tip}`} data-testid="save-state" data-state={kind}>
      <Icon name={kind === 'error' || kind === 'conflict' ? 'warn' : kind === 'saving' ? 'history' : kind === 'new' ? 'file' : 'ok'} size={15} />
      <span className="save-text">{label}</span>
    </button>
  );
}

/** Design | Nest & Cut: the two views of the open document. */
export function ViewSwitch() {
  const { t } = useT();
  const view = useStore(uiStore, s => viewOf(s.section));
  const item = (v: View, icon: 'pencil' | 'nest', keys: string) => (
    <button type="button" role="tab" aria-selected={view === v} className={view === v ? 'on' : ''} onClick={() => goView(v)}
      data-tip={t(`shell.view.${v}.tip` as Key)} data-keys={keys} data-testid={`view-${v}`}>
      <Icon name={icon} size={16} /><span className="view-label">{t(`shell.view.${v}` as Key)}</span>
    </button>
  );
  return (
    <div className="view-switch" role="tablist" aria-label={t('shell.view.label')}>
      {item('design', 'pencil', 'Alt+1')}{item('cut', 'nest', 'Alt+2')}
    </div>
  );
}

/**
 * The top bar: the app's name, the menus, the document's name and whether it is saved, the two views, undo and redo,
 * the language and the Properties panel. On narrow screens the menus fold into ☰.
 */
export function TopBar() {
  const { t, lang } = useT();
  const canUndo = useStore(projectStore, s => s.past.length > 0), canRedo = useStore(projectStore, s => s.future.length > 0);
  const section = useStore(uiStore, s => s.section);
  const inspector = useStore(uiStore, s => s.inspector), drawer = useStore(uiStore, s => s.drawer === 'props');
  const focus = useStore(designStore, s => s.focus);
  const [sheet, setSheet] = useState(false);
  const bar = useRef<HTMLElement>(null);
  const doc = section !== 'shop', work = viewOf(section) !== null && !(section === 'design' && focus);
  useEffect(() => {
    if (!sheet) return;
    const close = (e: PointerEvent) => { if (!bar.current?.contains(e.target as Node)) setSheet(false); };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [sheet]);
  const propsOn = inspector || drawer;
  return (
    <header className="topbar" ref={bar} data-work={work || undefined} data-testid="topbar">
      <button type="button" className="icon-btn top-menus" aria-label={t('shell.menu')} aria-expanded={sheet} onClick={() => setSheet(m => !m)} data-testid="top-menus">
        <Icon name="menu" />
      </button>
      <button type="button" className="brand" onClick={() => go('home')} aria-label={`${t('app.name')} — ${t('shell.start')}`} data-tip={t('shell.start')} data-testid="brand">
        <img className="brand-logo" src={`${import.meta.env.BASE_URL}icon-192.png`} width="26" height="26" alt="" data-testid="brand-logo" />
        <span className="brand-name">{t('app.name')}</span>
      </button>
      <MenuBar sheet={sheet} onRun={() => setSheet(false)} />
      {doc && <span className="top-doc"><DocName /><SaveState /></span>}
      <span className="top-spacer" />
      {doc && <ViewSwitch />}
      {doc && (
        <span className="top-history">
          <IconButton icon="undo" label={t('nav.undo')} keys="Ctrl+Z" disabled={!canUndo} onClick={undo} testId="undo" />
          <IconButton icon="redo" label={t('nav.redo')} keys="Ctrl+Y" disabled={!canRedo} onClick={redo} testId="redo" />
        </span>
      )}
      <button type="button" className="top-audit" onClick={() => uiStore.patch({ dialog: { app: 'audit' } })} aria-label={t('audit.title')} data-tip={t('audit.title')} data-testid="top-audit">
        <Icon name="audit" size={16} /><span className="top-audit-text">{t('audit.button')}</span>
      </button>
      <button type="button" className="lang" onClick={() => { uiStore.patch({ lang: lang === 'km' ? 'en' : 'km' }); savePrefs(); }} data-testid="lang"
        lang={lang === 'km' ? 'en' : 'km'} data-tip={t('settings.language')}>{t('nav.lang')}</button>
      {work && (
        <IconButton icon="panelRight" label={t(propsOn ? 'shell.props.hide' : 'shell.props.show')} keys="Ctrl+B" active={propsOn} onClick={togglePanel} testId="show-panel" />
      )}
    </header>
  );
}
