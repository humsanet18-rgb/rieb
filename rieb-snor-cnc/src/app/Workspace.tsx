import { type CSSProperties, type ReactNode } from 'react';
import { Icon } from '../components/icons';
import { IconButton, PanelCard, Stat } from '../components/ui';
import { PathPanel } from '../features/cutting-path/PathPanel';
import { RowList } from '../features/cutting-path/RowList';
import { EditorPanel } from '../features/editor/EditorPanel';
import { JobTotals, ResizeHandle, SelectionCard } from '../features/geometry/PropertiesPanel';
import { LayoutTable, layoutOutdated } from '../features/nesting/NestPanel';
import { SheetCanvas } from '../features/preview/SheetCanvas';
import { DesignsPanel } from '../features/svg-import/DesignsPanel';
import { ImportFailures } from '../features/svg-import/ImportPanel';
import { activeLayout, projectStore } from '../stores/project-store';
import { useStore } from '../stores/store';
import { modalOf, openModal, togglePanel, uiStore, type Section } from '../stores/ui-store';
import { useT, type Key } from './i18n';
import { NEXT } from './sections';
import { runTool, toolForSection, toolOf } from './tools';

/** Where the job stands on the sheet, and the button into the nesting workflow. */
function NestSummary() {
  const { t } = useT();
  const project = useStore(projectStore, s => s.project);
  const layout = activeLayout(project);
  return (
    <>
      {layout ? (
        <>
          <JobTotals layout={layout} />
          <dl className="stats"><Stat label={t('nest.mode')} value={t(`nest.mode.${project.settings.mode}`)} /></dl>
        </>
      ) : <p className="hint">{t(project.designs.length ? 'nestm.runFirst' : 'nestm.p.noDesigns')}</p>}
      {layoutOutdated(project, layout) && <p className="notice warn" data-testid="stale-summary">{t('nest.stale')}</p>}
      {layout && layout.unplaced.length > 0 && <p className="notice bad" data-testid="unplaced-summary">{t('nest.unplaced', { n: layout.unplaced.length })}</p>}
      <button type="button" className="btn primary block" onClick={() => openModal('nest')} data-testid="open-nesting">
        <Icon name="sliders" size={16} />{t('nestm.open')}
      </button>
    </>
  );
}

/** The totals on screens whose own cards do not already show them. */
function JobCard() {
  const { t } = useT();
  const layout = useStore(projectStore, s => activeLayout(s.project));
  return layout ? (
    <PanelCard title={t('props.job')} icon="layers" testId="job-card" actions={<span className="best-label">{t('nest.best')} #{layout.number}</span>}>
      <JobTotals layout={layout} head={false} />
    </PanelCard>
  ) : null;
}

function Controls({ section }: { section: Section }): ReactNode {
  const { t } = useT();
  const layouts = useStore(projectStore, s => s.project.layouts.length);
  const project = useStore(projectStore, s => s.project);
  const importOpen = useStore(uiStore, s => modalOf(s.dialog) === 'import');
  switch (section) {
    case 'import': return <>
      <div className="panel-actions">
        <button type="button" className="btn primary" onClick={() => openModal('import')} data-testid="open-import"><Icon name="upload" size={16} />{t('tool.importSvg')}</button>
        <button type="button" className="btn" onClick={() => openModal('text')} data-testid="open-text"><Icon name="text" size={16} />{t('nav.section.text')}</button>
      </div>
      {!importOpen && <ImportFailures />}
      <PanelCard title={t('card.designs')} icon="file"><DesignsPanel /></PanelCard>
      <JobCard />
    </>;
    case 'nest': return <>
      <PanelCard title={t('card.arrange')} icon="nest"><NestSummary /></PanelCard>
      {layouts > 0 && <PanelCard title={t('card.layouts')} icon="layers"><LayoutTable project={project} /></PanelCard>}
      {/* The cut order needs a layout; until then the card would only say so. */}
      {layouts > 0 && <PanelCard title={t('card.sequence')} icon="path" testId="sequence-card"><RowList /></PanelCard>}
    </>;
    case 'path': return <><PathPanel /><JobCard /></>;
    case 'editor': return <><EditorPanel /><JobCard /></>;
    default: return null;
  }
}

/**
 * The sheet, with one panel docked on its right, as in a photo editor: the selected pieces on top, then the screen's
 * results, the job totals and its workflow button. Selecting a piece never changes the sheet's width. (The panel is
 * still called "left" inside the app, so saved preferences keep working.)
 */
export function Workspace() {
  const { t } = useT();
  const section = useStore(uiStore, s => s.section);
  const panels = useStore(uiStore, s => s.panels);
  const drawer = useStore(uiStore, s => s.drawer);
  const width = useStore(uiStore, s => s.propsWidth);
  const next = NEXT[section], tool = toolForSection(section);
  return (
    <div className={'workspace' + (panels.left ? '' : ' no-left')} data-drawer={drawer ?? ''}
      style={{ '--rw-user': `${width}px` } as CSSProperties}>
      <SheetCanvas />
      <aside className="side left" aria-label={t(tool.label)} data-testid="side-panel">
        <ResizeHandle />
        <header className="side-head">
          <span className="side-icon"><Icon name={tool.icon} /></span>
          <div className="side-title">
            <h2>{t(tool.label)}</h2>
            <p>{t(`sec.${section}.sub` as Key)}</p>
          </div>
          <IconButton icon="panelRight" label={t('panel.hide')} onClick={() => togglePanel('left')} testId="hide-panel" />
        </header>
        <div className="side-body" key={section}><SelectionCard /><Controls section={section} /></div>
        {next && (
          <footer className="side-foot">
            <button type="button" className="btn block" onClick={() => runTool(next)} data-testid="next-section">
              {t('next.to', { name: t(toolOf(next).label) })}<Icon name="arrowRight" size={16} />
            </button>
          </footer>
        )}
      </aside>
    </div>
  );
}
