import { useEffect, type CSSProperties } from 'react';
import { Icon } from '../components/icons';
import { ConfirmHost } from '../components/ui';
import { CutInspector } from '../features/cut/CutInspector';
import { COMMANDS, isEnabled, keyName } from '../features/design/commands';
import { DesignInspector } from '../features/design/DesignProperties';
import { DesignWorkspace } from '../features/design/DesignWorkspace';
import { designStore } from '../features/design/design-store';
import { MainToolbar } from '../features/design/Toolbars';
import { rotateSelection } from '../features/geometry/AlignTools';
import { movePieces } from '../features/nesting/model';
import { selectAllOnSheet } from '../features/preview/select';
import { SheetCanvas } from '../features/preview/SheetCanvas';
import { QuickJob } from '../features/quick/QuickJob';
import { ShopScreen } from '../features/shop/ShopScreen';
import { hasTypedRows } from '../features/text/batch-store';
import { activeLayout, activeProfile, keepMineAsCopy, projectStore, reloadStored, setLayout } from '../stores/project-store';
import { useStore } from '../stores/store';
import { uiStore, viewOf, type View } from '../stores/ui-store';
import { refreshToolpaths, saveNow } from './actions';
import { Dialogs } from './Dialogs';
import { FilePicker } from './FilePicker';
import { useT } from './i18n';
import { PropertyBar } from './PropertyBar';
import { Start } from './Start';
import { StatusBar } from './StatusBar';
import { Toolbox } from './Toolbox';
import { TooltipHost } from './Tooltip';
import { TopBar } from './TopBar';

const ALIASES: Record<string, string> = { 'Ctrl+Shift+Z': 'Ctrl+Y' };
const STEPS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** The Nest & Cut view's own keys: select all, the two canvas tools, and moving or turning pieces by hand. */
function onCutKey(e: KeyboardEvent, k: string): void {
  const ui = uiStore.get();
  if (k === 'Esc') { uiStore.patch({ selected: [], drawer: null, highlightRow: null, layersOpen: false }); return; }
  if (k === 'Ctrl+A') { e.preventDefault(); selectAllOnSheet(); return; }
  if (k === 'V' || k === 'H') { uiStore.patch({ tool: k === 'V' ? 'select' : 'pan' }); return; }
  const { project } = projectStore.get(), layout = activeLayout(project), keys = ui.selected;
  if (!keys.length || !layout || project.settings.mode !== 'manual' || layout.mode === 'keep') return;
  const step = STEPS[e.key];
  if (step && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault();
    const n = e.shiftKey ? 10 : 1;
    setLayout(movePieces(layout, keys, step[0] * n, step[1] * n));
    return;
  }
  if (k === 'R') rotateSelection();
}

/**
 * Keys outside the Design view (which has its own handler with every command's shortcut): Ctrl+S everywhere, the
 * shortcuts marked `anywhere` (open, save as, the views, Properties, help…), and the Nest & Cut keys.
 */
function onKey(e: KeyboardEvent) {
  if (e.defaultPrevented || e.isComposing) return;
  const target = e.target as HTMLElement, typing = /^(INPUT|SELECT|TEXTAREA)$/.test(target.tagName) || target.isContentEditable;
  let k = keyName(e);
  k = ALIASES[k] ?? k;
  if (k === 'Ctrl+S') { e.preventDefault(); void saveNow(); return; }
  const ui = uiStore.get();
  if (typing || ui.dialog || document.querySelector('dialog[open]') || target.closest('[role="menu"]') || ui.section === 'design') return;
  // The shop keeps its own records; only Help works there.
  const c = COMMANDS.find(x => x.anywhere && x.keys === k && (ui.section !== 'shop' || x.id === 'help.guide'));
  if (c) { e.preventDefault(); if (isEnabled(c)) c.run(); return; }
  if (viewOf(ui.section) === 'cut') onCutKey(e, k);
}

/** Unsaved work or a running job gets the browser's leave-page warning. */
/** The browser asks before leaving while a save, a job, or typed text rows (which are never stored) would be lost. */
function onLeave(e: BeforeUnloadEvent) {
  if (projectStore.get().saveState !== 'saved' || uiStore.get().job || hasTypedRows()) e.preventDefault();
}

/** Shown when another tab saved this document after this tab last read it; nothing was overwritten. */
function ConflictBar() {
  const { t } = useT();
  const conflict = useStore(projectStore, s => s.saveState === 'error' && s.saveError === 'conflict');
  if (!conflict) return null;
  return (
    <div className="conflict-bar" role="alert" data-testid="conflict-bar">
      <Icon name="warn" size={18} />
      <p><b>{t('shell.conflict.title')}</b> {t('shell.conflict.body')}</p>
      <button type="button" className="btn small primary" onClick={() => void keepMineAsCopy()} data-testid="conflict-copy">{t('shell.conflict.copy')}</button>
      <button type="button" className="btn small" onClick={() => void reloadStored()} data-testid="conflict-reload">{t('shell.conflict.reload')}</button>
    </div>
  );
}

/**
 * The workspace: one document in two views. The property bar along the top, the toolbox on the left, the canvas, the
 * Properties panel on the right and the status bar along the bottom. Focus mode (F9) leaves only the canvas.
 */
function Workspace({ view }: { view: View }) {
  const { t } = useT();
  const focus = useStore(designStore, s => s.focus) && view === 'design';
  const strip = useStore(designStore, s => s.strip);
  const inspector = useStore(uiStore, s => s.inspector), drawer = useStore(uiStore, s => s.drawer === 'props');
  const width = useStore(uiStore, s => s.propsWidth);
  return (
    <div className="ws" data-view={view} data-focus={focus || undefined} data-props={inspector || undefined} style={{ '--ins-w': `${width}px` } as CSSProperties}>
      {!focus && <PropertyBar view={view} />}
      {!focus && view === 'design' && strip && <MainToolbar />}
      <div className="ws-body">
        {!focus && <Toolbox view={view} />}
        <main className="ws-canvas" id="main" aria-label={t(view === 'design' ? 'shell.view.design' : 'shell.view.cut')}>
          {view === 'design' ? <DesignWorkspace /> : <div className="workspace"><SheetCanvas /></div>}
        </main>
        {!focus && (view === 'design' ? <DesignInspector /> : <CutInspector />)}
        {drawer && <button type="button" className="ins-scrim" aria-label={t('shell.props.hide')} onClick={() => uiStore.patch({ drawer: null })} data-testid="props-scrim" />}
      </div>
      <StatusBar view={view} />
    </div>
  );
}

function Page() {
  const section = useStore(uiStore, s => s.section);
  if (section === 'shop') return <main className="page-main" id="main"><ShopScreen /></main>;
  if (section === 'quick') return <main className="page-main" id="main"><QuickJob /></main>;
  return <main className="page-main" id="main"><Start /></main>;
}

export function App() {
  const { lang } = useT();
  const theme = useStore(uiStore, s => s.theme);
  const toastState = useStore(uiStore, s => s.toast);
  const layout = useStore(projectStore, s => activeLayout(s.project));
  const profile = useStore(projectStore, activeProfile);
  const cut = useStore(projectStore, s => s.project.settings.cut);
  const section = useStore(uiStore, s => s.section);
  const view = viewOf(section);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.lang = lang;
  }, [theme, lang]);
  useEffect(() => {
    const id = setTimeout(() => void refreshToolpaths(), 200);
    return () => clearTimeout(id);
  }, [layout, profile, cut]);
  useEffect(() => {
    window.addEventListener('keydown', onKey);
    window.addEventListener('beforeunload', onLeave);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('beforeunload', onLeave); };
  }, []);
  return (
    <div className="app" data-testid="app" data-section={section} data-view={view ?? 'page'}>
      <TopBar />
      <ConflictBar />
      {view ? <Workspace view={view} /> : <Page />}
      <FilePicker />
      <Dialogs />
      <ConfirmHost />
      <TooltipHost />
      {toastState && (
        <div key={toastState.id} className={'toast' + (toastState.bad ? ' bad' : '')} role={toastState.bad ? 'alert' : 'status'} data-testid="toast">
          <Icon name={toastState.bad ? 'error' : 'ok'} size={18} />{toastState.text}
        </div>
      )}
    </div>
  );
}
