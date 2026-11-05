import { Icon } from '../components/icons';
import { editable, selectionBBox } from '../engines/vector-engine/document';
import { hasBlocking } from '../engines/toolpath-engine/validate';
import { readiness } from '../features/machine-settings/calibration';
import { docOf, fitPage } from '../features/design/actions';
import { designStore } from '../features/design/design-store';
import { fitSheet, sheetView } from '../features/preview/sheet-view';
import { activeLayout, activeProfile, projectStore } from '../stores/project-store';
import { useStore } from '../stores/store';
import { openModal, uiStore, type View } from '../stores/ui-store';
import { formatDuration, useT, type Key } from './i18n';
import { UnitSelect, useLength } from './units';

/** A job running in a worker (import, nesting, cutting paths, export), with how far it has got. */
function JobProgress() {
  const { t } = useT();
  const job = useStore(uiStore, s => s.job);
  if (!job) return null;
  const pct = Math.round(job.progress * 100);
  return (
    <span className="sb sb-job" role="status" data-testid="bottom-job">
      <span>{t(`bottom.job.${job.kind}` as Key)}</span>
      <span className="sb-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}><i style={{ width: `${Math.max(4, pct)}%` }} /></span>
      <b>{pct}%</b>
    </span>
  );
}

/** The machine profile the files are written for and whether it was checked on the machine. The app does not connect to it. */
function MachineStatus() {
  const { t } = useT();
  const profile = useStore(projectStore, activeProfile);
  const ready = readiness(profile);
  return (
    <button type="button" className={'sb sb-btn machine-sb ' + ready} data-tip={`${t('sb.machine')} · ${t(`calib.ready.${ready}` as Key)} · ${t('machine.offline')}`}
      onClick={() => openModal('machine')} data-testid="status-machine">
      <Icon name="machine" size={14} /><span className="machine-sb-name">{profile.name}</span>
      <span className="hide-sm"> · F{profile.feed} S{profile.power}</span><i className="dot" aria-hidden="true" />
    </button>
  );
}

function SaveStatus() {
  const { t } = useT();
  const state = useStore(projectStore, s => s.saveState), error = useStore(projectStore, s => s.saveError), pristine = useStore(projectStore, s => s.pristine);
  const kind = state === 'error' ? (error === 'conflict' ? 'conflict' : 'error') : pristine ? 'new' : state;
  return (
    <span className={'sb save-sb ' + kind} data-testid="status-save">
      <Icon name={kind === 'error' || kind === 'conflict' ? 'warn' : kind === 'saving' ? 'history' : 'ok'} size={14} /><span className="sb-text">{t(`shell.save.${kind}` as Key)}</span>
    </span>
  );
}

function DesignStatus() {
  const { t } = useT();
  const L = useLength();
  const cursor = useStore(designStore, s => (s.cursor ? `${L.fmt(s.cursor[0])}, ${L.fmt(s.cursor[1])}` : '—'));
  const zoom = useStore(designStore, s => Math.round((s.zoom * 25.4 / 96) * 100));
  const doc = useStore(projectStore, s => docOf(s.project));
  const raw = useStore(designStore, s => s.selected);
  const ids = editable(doc, raw), box = selectionBBox(doc, ids);
  const layer = doc.layers.find(l => l.id === doc.activeLayerId);
  const objects = doc.layers.reduce((n, l) => n + l.items.length, 0);
  return (
    <>
      <span className="sb sb-cursor" data-tip={t('sb.cursor')}><Icon name="target" size={14} /><span data-testid="design-cursor">{cursor}</span></span>
      <span className="sb" data-testid="design-selection" data-tip={t('sb.size')}>
        {/* On phones a selection shows its size alone. */}
        <span className={box ? 'hide-xs' : undefined}>{ids.length ? t('design.status.selected', { n: ids.length }) : t('design.status.nothing')}{box && ' · '}</span>
        {box && <b>{L.fmt(box.x1 - box.x0)} × {L.show(box.y1 - box.y0)}</b>}
      </span>
      <span className="sb sb-unit"><UnitSelect testId="sb-unit" label={t('sb.unit')} /></span>
      <button type="button" className="sb sb-btn" onClick={fitPage} data-tip={t('sb.zoomFit')} data-testid="design-zoom">{t('design.status.zoom', { n: zoom })}</button>
      <span className="sb hide-sm" data-testid="sb-objects">{t('sb.objects', { n: objects })}</span>
      <span className="sb hide-md">{t('design.status.layer', { name: layer?.name ?? '' })}</span>
    </>
  );
}

function CutStatus() {
  const { t, lang } = useT();
  const cursor = useStore(sheetView, s => (s.cursor ? `X ${s.cursor[0].toFixed(1)}  Y ${s.cursor[1].toFixed(1)} mm` : 'X — Y —'));
  const scale = useStore(sheetView, s => s.scale), selection = useStore(sheetView, s => s.selection), flagged = useStore(sheetView, s => s.flagged);
  const selected = useStore(uiStore, s => s.selected.length);
  const pieces = useStore(projectStore, s => activeLayout(s.project)?.sheets.reduce((n, x) => n + x.pieces.length, 0) ?? 0);
  const paths = useStore(uiStore, s => s.toolpaths), busy = useStore(uiStore, s => s.toolpathBusy);
  const feed = useStore(projectStore, s => activeProfile(s).feed);
  const errors = paths ? paths.issues.filter(i => i.severity === 'error').length : 0;
  const length = paths?.sheets.reduce((n, s) => n + s.length, 0) ?? 0;
  const state = busy ? 'busy' : !paths ? '' : hasBlocking(paths.issues) ? 'bad' : 'ok';
  return (
    <>
      <span className="sb sb-cursor" data-tip={t('sb.cursor')}><Icon name="target" size={14} /><span data-testid="readout">{cursor}</span></span>
      <span className="sb" data-testid="status-selection">
        <span className={selection ? 'hide-xs' : undefined}>{selected ? t('status.selection', { n: selected }) : t('status.none')}{selection && ' · '}</span>
        {selection && <b className="sb-dim">{selection.w.toFixed(1)} × {selection.h.toFixed(1)} mm</b>}
      </span>
      <button type="button" className="sb sb-btn" onClick={fitSheet} data-tip={t('canvas.fit')} data-testid="status-zoom">{t('status.zoom')} <b>{Math.round(scale * 100)}%</b></button>
      <span className="sb hide-sm" data-testid="sb-pieces">{t('sb.pieces', { n: pieces })}</span>
      {flagged > 0 && <span className="sb path-state bad" data-testid="status-flagged"><Icon name="warn" size={14} />{t('status.flagged', { n: flagged })}</span>}
      <span className={'sb path-state ' + state} data-testid="status-path">
        <Icon name={busy ? 'history' : !paths ? 'info' : errors ? 'error' : 'ok'} size={14} />
        {busy ? t('status.busy') : !paths ? t('status.noPath') : errors ? t('status.errors', { n: errors }) : t('status.ready')}
        {paths && !busy && <span className="hide-md"> · {(length / 1000).toFixed(2)} {t('unit.m')} · {feed > 0 ? formatDuration(lang, length / feed) : '—'}</span>}
      </span>
    </>
  );
}

/** The bottom line of the workspace: where the pointer is, what is selected, the unit and zoom, the job, the machine and the save state. */
export function StatusBar({ view }: { view: View }) {
  return (
    <footer className="statusbar" data-testid="statusbar" data-view={view}>
      {view === 'design' ? <DesignStatus /> : <CutStatus />}
      <span className="sb-push" />
      <JobProgress />
      <MachineStatus />
      <SaveStatus />
    </footer>
  );
}
