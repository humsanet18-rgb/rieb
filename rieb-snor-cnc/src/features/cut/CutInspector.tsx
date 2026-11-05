import { useEffect, type ReactNode } from 'react';
import { generate } from '../../app/actions';
import { Inspector, InspectorSection, revealSection, useSections, type SectionsApi } from '../../app/Inspector';
import { useT, type Key } from '../../app/i18n';
import { useFlow, type FlowState } from '../../app/sections';
import { Icon, type IconName } from '../../components/icons';
import { SelectField, Stat } from '../../components/ui';
import { hasBlocking } from '../../engines/toolpath-engine/validate';
import { activeLayout, activeProfile, commit, projectStore } from '../../stores/project-store';
import { useStore } from '../../stores/store';
import { CUT_SECTIONS, focusCut, goView, modalOf, openModal, uiStore, type CutSection, type ToolModal } from '../../stores/ui-store';
import { CutFields } from '../cutting-path/CutFields';
import { PathTable } from '../cutting-path/PathPanel';
import { ReviewPanel } from '../cutting-path/ReviewPanel';
import { RowList } from '../cutting-path/RowList';
import { sendToProduction } from '../design/actions';
import { EditorPanel } from '../editor/EditorPanel';
import { JobTotals, SelectionCard } from '../geometry/PropertiesPanel';
import { readiness } from '../machine-settings/calibration';
import { ArrangeControls, LayoutTable } from '../nesting/NestPanel';
import { SheetPanel } from '../nesting/SheetPanel';
import { DesignsPanel } from '../svg-import/DesignsPanel';
import { ImportFailures } from '../svg-import/ImportPanel';

const CONTEXT = 'cut';
const ICON: Record<CutSection, IconName> = { pieces: 'file', nesting: 'nest', machine: 'machine', path: 'path', simulate: 'editor', export: 'download' };

/** A small heading inside a section, for a group of fields. */
const Sub = ({ children }: { children: ReactNode }) => <h4 className="ins-sub">{children}</h4>;

/** The pieces to nest: from the Design page, from SVG files, or typed with the Khmer text window. */
function Pieces() {
  const { t } = useT();
  const drawn = useStore(projectStore, s => (s.project.document?.layers ?? []).some(l => l.items.length > 0));
  const importOpen = useStore(uiStore, s => s.dialog !== null && typeof s.dialog === 'object' && 'tool' in s.dialog && s.dialog.tool === 'import');
  return (
    <>
      <div className="btn-col">
        <button type="button" className="btn block" disabled={!drawn} onClick={() => { if (sendToProduction()) focusCut('nesting'); }}
          data-tip={t('cut.fromDesign.tip')} data-testid="cut-from-design">
          <Icon name="send" size={16} />{t('cut.fromDesign')}
        </button>
        <div className="btn-row">
          <button type="button" className="btn" onClick={() => openModal('import')} data-testid="open-import"><Icon name="upload" size={16} />{t('tool.importSvg')}</button>
          <button type="button" className="btn" onClick={() => openModal('text')} data-testid="open-text"><Icon name="text" size={16} />{t('nav.section.text')}</button>
        </div>
      </div>
      {!importOpen && <ImportFailures />}
      <DesignsPanel />
    </>
  );
}

/**
 * While a window edits the same settings, the section says so instead of showing a second copy: a value has one place
 * to be typed at a time, and the window's changes can still be cancelled.
 */
function InWindow({ title }: { title: Key }) {
  const { t } = useT();
  return <p className="notice info" data-testid="in-window">{t('cut.inWindow', { what: t(title) })}</p>;
}
const useInWindow = (tool: ToolModal) => useStore(uiStore, s => modalOf(s.dialog) === tool);

/** The foam sheet, the arrangement and the button that nests; the layouts made so far and their totals. */
function Nesting() {
  const { t } = useT();
  const project = useStore(projectStore, s => s.project);
  const layout = activeLayout(project);
  const inWindow = useInWindow('nest');
  return (
    <>
      {inWindow ? <InWindow title="nestm.title" /> : <>
        <Sub>{t('card.sheet')}</Sub>
        <SheetPanel />
        <Sub>{t('card.arrange')}</Sub>
        <ArrangeControls quiet />
      </>}
      <button type="button" className="btn block" onClick={() => openModal('nest')} data-testid="open-nesting">
        <Icon name="sliders" size={16} />{t('cut.nestMore')}
      </button>
      {project.layouts.length > 0 && <>
        <Sub>{t('card.layouts')}</Sub>
        <LayoutTable project={project} />
      </>}
      {layout && <JobTotals layout={layout} />}
    </>
  );
}

/** The machine profile the file is written for, and whether it was checked on the machine. */
function Machine() {
  const { t } = useT();
  const state = useStore(projectStore, s => s);
  const profile = activeProfile(state), ready = readiness(profile);
  const inWindow = useInWindow('machine');
  return (
    <>
      {inWindow ? <InWindow title="calib.title" /> : (
        <div className="fields">
          <SelectField label={t('machine.profile')} value={profile.id} testId="cut-profile" onChange={id => commit(p => ({ ...p, profileId: id }))}
            options={state.profiles.map(p => ({ value: p.id, label: p.name || '—' }))} />
        </div>
      )}
      <dl className="stats">
        <Stat label={t('machine.feed')} value={profile.feed} testId="cut-feed" />
        <Stat label={t('machine.power')} value={profile.power} />
      </dl>
      <p className={'notice ' + (ready === 'verified' ? 'ok' : 'warn')} data-testid="cut-ready">{t(`calib.ready.${ready}` as Key)}</p>
      <p className="hint">{t('machine.offline')}</p>
      <button type="button" className="btn block" onClick={() => openModal('machine')} data-testid="open-machine">
        <Icon name="machine" size={16} />{t('cut.machineMore')}
      </button>
    </>
  );
}

/** How the wire goes round the pieces: order, the rows, the length and time, and what the check found. */
function Path() {
  const { t } = useT();
  const hasLayout = useStore(projectStore, s => !!activeLayout(s.project));
  const inWindow = useInWindow('toolpath');
  return (
    <>
      {inWindow ? <InWindow title="toolpath.title" /> : <div className="fields"><CutFields /></div>}
      <button type="button" className="btn block" onClick={() => openModal('toolpath')} disabled={!hasLayout} data-testid="open-toolpath">
        <Icon name="sliders" size={16} />{t('cut.pathMore')}
      </button>
      <Sub>{t('card.paths')}</Sub>
      <PathTable />
      <Sub>{t('card.review')}</Sub>
      <div data-testid="review-card"><ReviewPanel /></div>
      {hasLayout && <>
        <Sub>{t('card.sequence')}</Sub>
        <div data-testid="sequence-card"><RowList /></div>
      </>}
    </>
  );
}

/** Where the wire is in the playback, step by step, with the G-code line it is on. */
function Simulate() {
  const { t } = useT();
  const hasLayout = useStore(projectStore, s => !!activeLayout(s.project));
  return (
    <>
      <p className="hint">{t('cut.simulate.hint')}</p>
      <EditorPanel />
      <button type="button" className="btn block" onClick={() => openModal('gcode')} disabled={!hasLayout} data-testid="dock-gcode">
        <Icon name="code" size={16} />{t('cut.gcodeMore')}
      </button>
    </>
  );
}

/** Whether the files can be written, and the window that writes them after the safety check. */
function Export() {
  const { t } = useT();
  const paths = useStore(uiStore, s => s.toolpaths), busy = useStore(uiStore, s => s.toolpathBusy), confirmed = useStore(uiStore, s => s.confirmed);
  const blocked = !!paths && hasBlocking(paths.issues);
  return (
    <>
      <p className={'notice ' + (!paths || busy ? 'info' : blocked ? 'bad' : confirmed ? 'ok' : 'warn')} data-testid="cut-export-state">
        {!paths || busy ? t(busy ? 'path.busy' : 'path.none') : blocked ? t('review.blocked') : confirmed ? t('cut.state.done') : t('export.needConfirm')}
      </p>
      <button type="button" className="btn primary block" onClick={() => openModal('export')} disabled={!paths || busy} data-testid="cut-export">
        <Icon name="download" size={16} />{t('cut.next.export')}
      </button>
    </>
  );
}

/** The one next thing to do, from the same job state as the section marks. */
function NextStep({ flow }: { flow: Record<string, FlowState> }) {
  const { t } = useT();
  const busy = useStore(uiStore, s => !!s.job);
  const drawn = useStore(projectStore, s => (s.project.document?.layers ?? []).some(l => l.items.length > 0));
  let label: Key, icon: IconName, run: () => void, testId = 'next-step';
  if (flow.import !== 'done') {
    label = 'cut.next.pieces'; icon = drawn ? 'send' : 'upload';
    run = drawn ? () => { if (sendToProduction()) focusCut('nesting'); } : () => openModal('import');
  } else if (flow.nest !== 'done') {
    label = flow.nest === 'stale' ? 'cut.next.renest' : 'cut.next.nest'; icon = 'nest';
    run = () => { focusCut('nesting'); void generate(); };
  } else if (flow.machine !== 'done') { label = 'cut.next.machine'; icon = 'machine'; run = () => openModal('machine'); }
  else if (flow.path === 'errors') { label = 'cut.next.fix'; icon = 'warn'; run = () => focusCut('path'); }
  else if (flow.path !== 'done') { label = 'cut.next.path'; icon = 'path'; run = () => focusCut('path'); }
  else { label = flow.export === 'done' ? 'cut.next.done' : 'cut.next.export'; icon = 'download'; run = () => openModal('export'); testId = 'next-export'; }
  return (
    <button type="button" className="btn primary block" disabled={busy} onClick={run} data-testid={testId}>
      <Icon name={icon} size={16} /><span>{t(label)}</span><Icon name="arrowRight" size={14} />
    </button>
  );
}

const STATE_OF = (flow: ReturnType<typeof useFlow>): Partial<Record<CutSection, FlowState>> =>
  ({ pieces: flow.import, nesting: flow.nest, machine: flow.machine, path: flow.path, export: flow.export });

function Sections({ api }: { api: SectionsApi }) {
  const { t } = useT();
  const flow = useFlow();
  const state = STATE_OF(flow);
  const body: Record<CutSection, ReactNode> = { pieces: <Pieces />, nesting: <Nesting />, machine: <Machine />, path: <Path />, simulate: <Simulate />, export: <Export /> };
  return (
    <>
      {CUT_SECTIONS.map(id => (
        <InspectorSection key={id} api={api} id={id} title={t(`cut.${id}` as Key)} icon={ICON[id]} state={state[id]} testId={`cut-${id}`}>
          {body[id]}
        </InspectorSection>
      ))}
    </>
  );
}

/**
 * The Properties panel of the Nest & Cut view: the job in its order, one foldable section per step, each with a mark
 * for whether it is done. The selected pieces come first. The footer offers the next step.
 */
export function CutInspector() {
  const { t } = useT();
  const focus = useStore(uiStore, s => s.cutFocus);
  const designs = useStore(projectStore, s => s.project.designs.length);
  const flow = useFlow();
  const api = useSections(CONTEXT, designs ? 'nesting' : 'pieces');
  // A menu, a button or the view switch asked for a section: open it and scroll to it.
  useEffect(() => { if (focus.n) revealSection(CONTEXT, focus.section, designs ? 'nesting' : 'pieces'); }, [focus, designs]);
  return (
    <Inspector view="cut" title={t('shell.view.cut')} subtitle={t('shell.view.cut.tip')} footer={<NextStep flow={flow} />}>
      <SelectionCard />
      <Sections api={api} />
      {!designs && (
        <p className="hint ins-note">
          <button type="button" className="link" onClick={() => goView('design')} data-testid="cut-to-design">{t('cut.toDesign')}</button>
        </p>
      )}
    </Inspector>
  );
}
