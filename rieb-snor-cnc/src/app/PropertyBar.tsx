import type { ReactNode } from 'react';
import { Icon, type IconName } from '../components/icons';
import { Check, IconButton } from '../components/ui';
import { activeLayout, projectStore } from '../stores/project-store';
import { useStore } from '../stores/store';
import { savePrefs, SNAP_MM, uiStore, type Layers } from '../stores/ui-store';
import { command, isEnabled } from '../features/design/commands';
import { useSelection } from '../features/design/DesignProperties';
import { designStore, DRAW_TOOLS } from '../features/design/design-store';
import { useCommandStates } from '../features/design/MenuBar';
import { pickedNodes, nodeItem } from '../features/design/node-tool';
import { openPanel } from '../features/design/panels';
import { SHAPE_OPTIONS, TOOL_DEFS, TOOL_HINTS } from '../features/design/Toolbars';
import { textTool, usingRows } from '../features/design/text-tool';
import { batchStore, rowsReady } from '../features/text/batch-store';
import { textProblems, textStore } from '../features/text/text-store';
import { selectAllOnSheet } from '../features/preview/select';
import { fitSheet, sheetView, zoomSheet } from '../features/preview/sheet-view';
import { nodeCount } from '../engines/vector-engine/path';
import { cancelJob, generate } from './actions';
import { useT, type Key } from './i18n';
import { useLength } from './units';

/** A command from the registry as a property-bar button: the icon, with the name and shortcut in the tooltip. */
function Cmd({ id, text, primary }: { id: string; text?: boolean; primary?: boolean }) {
  const { t } = useT();
  const c = command(id);
  if (!c) return null;
  const label = t(c.label), checked = c.checked?.();
  return (
    <button type="button" className={(text ? 'btn small' + (primary ? ' primary' : '') : 'tb-btn') + (checked ? ' on' : '')} disabled={!isEnabled(c)} onClick={c.run}
      aria-pressed={c.checked ? !!checked : undefined} data-tip={label} data-keys={c.keys} aria-label={label} data-testid={`pb-${id}`}>
      <Icon name={c.icon ?? 'more'} size={text ? 16 : 18} />{text && <span>{label}</span>}
    </button>
  );
}

const Sep = () => <span className="pb-sep" aria-hidden="true" />;
const Group = ({ children, label }: { children: ReactNode; label?: string }) => <span className="pb-group" role="group" aria-label={label}>{children}</span>;

/** What the bar is showing, as a short label at its start. */
function Lead({ icon, text, testId }: { icon: IconName; text: string; testId?: string }) {
  return <span className="pb-lead" data-testid={testId}><Icon name={icon} size={16} /><span className="pb-lead-text">{text}</span></span>;
}

function Cmds({ ids }: { ids: string[] }) {
  useCommandStates(ids);
  return <>{ids.map((id, k) => (id === '|' ? <Sep key={`s${k}`} /> : <Cmd key={id} id={id} />))}</>;
}

/** Pick tool, nothing selected: the page and the ways to put something on it. */
function PageBar() {
  const { t } = useT();
  const L = useLength();
  // Numbers, not a new object: a store selector must return the same value while nothing changed.
  const w = useStore(projectStore, s => s.project.document?.page.w ?? s.project.settings.sheetW);
  const h = useStore(projectStore, s => s.project.document?.page.h ?? s.project.settings.sheetH);
  const page = { w, h };
  return (
    <>
      <button type="button" className="pb-chip" onClick={() => openPanel('size', 'page')} data-tip={t('design.cmd.pageSetup')} data-testid="pb-page">
        <Icon name="file" size={16} /><span>{t('pb.page')}</span><b>{L.fmt(page.w, 0)} × {L.show(page.h, 0)}</b>
      </button>
      <Sep />
      <Group><Cmd id="tool.text" text /><Cmd id="file.importSvg" text /></Group>
      <Sep />
      <Group><Cmds ids={['edit.selectAll', 'edit.paste', '|', 'view.grid', 'view.rulers', 'view.snap']} /></Group>
    </>
  );
}

/** A selection: what it is and how big, and the commands for it. */
function SelectionBar() {
  const { t } = useT();
  const L = useLength();
  const { items, box } = useSelection();
  const one = items.length === 1 ? items[0] : null;
  const text = one?.type === 'path' && one.text;
  return (
    <>
      <Lead icon={one?.type === 'group' ? 'group' : text ? 'text' : 'pointer'} text={one ? one.name : t('pb.objects', { n: items.length })} testId="pb-selection" />
      {box && <button type="button" className="pb-chip" onClick={() => openPanel('size')} data-tip={t('ins.size')} data-testid="pb-size">
        <b>{L.fmt(box.x1 - box.x0)} × {L.show(box.y1 - box.y0)}</b>
      </button>}
      <Sep />
      <Group><Cmds ids={['object.rotateCcw', 'object.rotateCw', 'object.flipH', 'object.flipV']} /></Group>
      <Sep />
      <Group><Cmds ids={['vector.join', 'vector.separate', 'vector.clean', '|', 'object.group', 'object.ungroup', '|', 'arrange.front', 'arrange.back']} /></Group>
      <Sep />
      {text && <Cmd id="text.edit" text />}
      <Cmd id="cnc.check" />
      <Cmd id="cnc.send" text primary />
    </>
  );
}

/** The Text tool: where the text goes, its size as it will be cut, and Convert to curves. */
function TextBar() {
  const { t } = useT();
  const L = useLength();
  const rows = useStore(textTool, usingRows);
  const r = useStore(textTool, s => (usingRows(s) ? null : s.preview?.result ?? null));
  const editing = useStore(textTool, s => !!s.editing);
  // Convert to curves is enabled by the text's own state.
  useStore(textStore, s => { const p = textProblems(s); return !p.text && !p.settings; });
  useStore(batchStore, () => rowsReady());
  useStore(textStore, () => rowsReady());
  return (
    <>
      <Lead icon="text" text={t(editing ? 'cmd.editText' : 'tt.tool')} />
      {r ? <span className="pb-chip static" data-testid="pb-text-size"><span>{t('pb.text.size')}</span><b>{L.fmt(r.width)} × {L.show(r.height)}</b></span>
        : <span className="pb-hint">{t('pb.text.place')}</span>}
      <Sep />
      {/* Each row's font comes from its style, so there is no one font to choose here. */}
      {!rows && <Cmd id="window.fonts" />}
      <Cmd id="text.convert" text primary />
    </>
  );
}

/** A drawing tool: its own settings, such as the number of sides, and how to use it. */
function DrawBar() {
  const { t } = useT();
  const tool = useStore(designStore, s => s.tool);
  useStore(designStore, s => `${s.sides},${s.points},${s.inner},${s.turns},${s.cols},${s.rows}`);
  const s = designStore.get(), def = TOOL_DEFS.find(d => d.id === tool), hint = TOOL_HINTS[tool], options = SHAPE_OPTIONS[tool] ?? [];
  const num = (v: string, lo: number, hi: number) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : null; };
  return (
    <>
      {def && <Lead icon={def.icon} text={t(def.label)} />}
      {options.map(o => (
        <label key={o.key} className="pb-field">
          <span>{t(o.label)}</span>
          <input type="number" min={o.min} max={o.max} step={o.step} value={o.pct ? Math.round(s[o.key] * 100) : s[o.key]} data-testid={`opt-${o.key}`}
            onChange={e => { const n = num(e.target.value, o.min, o.max); if (n !== null) designStore.patch({ [o.key]: o.pct ? n / 100 : Math.round(n) }); }} />
        </label>
      ))}
      {hint && <span className="pb-hint" data-testid="dock-tool-hint">{t(hint)}</span>}
    </>
  );
}

/** The Shape tool: the nodes of the one selected curve. */
function NodeBar() {
  const { t } = useT();
  useStore(designStore, s => `${s.selected.join()}|${s.nodes?.picked.length ?? 0}`);
  useStore(projectStore, s => s.project.document);
  const item = nodeItem(), picked = pickedNodes().length;
  return (
    <>
      <Lead icon="node" text={t('design.tool.node')} />
      {item ? <>
        <span className="pb-chip static" data-testid="pb-node-count">{t('pb.node.count', { n: picked, total: nodeCount(item.subpaths) })}</span>
        <Sep />
        <Group><Cmds ids={['node.add', 'node.delete', '|', 'node.line', 'node.curve']} /></Group>
        <span className="pb-hint">{t(item.text ? 'pb.node.textNote' : 'design.hint.node')}</span>
      </> : <span className="pb-hint" data-testid="pb-node-none">{t('pb.node.none')}</span>}
    </>
  );
}

/** Zoom, Pan and Measure: the view commands. */
function ViewBar() {
  const { t } = useT();
  const tool = useStore(designStore, s => s.tool);
  const zoom = useStore(designStore, s => Math.round((s.zoom * 25.4 / 96) * 100));
  const def = TOOL_DEFS.find(d => d.id === tool), hint = TOOL_HINTS[tool];
  return (
    <>
      {def && <Lead icon={def.icon} text={t(def.label)} />}
      <Group><Cmds ids={['view.zoomOut']} /><span className="pb-zoom" data-testid="pb-zoom">{zoom}%</span><Cmds ids={['view.zoomIn', '|', 'view.zoom100', 'view.fitPage', 'view.fitSelection']} /></Group>
      {hint && <span className="pb-hint">{t(hint)}</span>}
    </>
  );
}

function DesignBar() {
  const tool = useStore(designStore, s => s.tool);
  const has = useStore(designStore, s => s.selected.length > 0);
  if (tool === 'text') return <TextBar />;
  if (tool === 'node') return <NodeBar />;
  // A drawing tool keeps its options first; what it just drew stays selected, with its commands after them.
  if (DRAW_TOOLS.includes(tool)) return has ? <><DrawBar /><Sep /><SelectionBar /></> : <DrawBar />;
  if (tool === 'zoom' || tool === 'pan' || tool === 'measure') return <ViewBar />;
  return has ? <SelectionBar /> : <PageBar />;
}

const LAYERS: (keyof Layers)[] = ['designs', 'toolpath', 'direction', 'bridges', 'rows', 'order', 'start', 'zones', 'issues', 'dims', 'grid'];

/** What the sheet shows, as a menu of check boxes. */
function LayersMenu() {
  const { t } = useT();
  const layers = useStore(uiStore, s => s.layers), open = useStore(uiStore, s => s.layersOpen);
  return (
    <details className="layers" open={open} onToggle={e => { const o = e.currentTarget.open; if (o !== uiStore.get().layersOpen) uiStore.patch({ layersOpen: o }); }}>
      <summary data-tip={t('canvas.layers')} data-testid="layers"><Icon name="layers" size={18} /><span className="layers-text">{t('canvas.layers')}</span></summary>
      <div className="layer-menu">
        {LAYERS.map(k => (
          <Check key={k} label={<><i className={`key ${k}`} />{t(`layer.${k}` as Key)}</>} checked={layers[k]} testId={`layer-${k}`}
            onChange={v => { uiStore.patch({ layers: { ...uiStore.get().layers, [k]: v } }); savePrefs(); }} />
        ))}
      </div>
    </details>
  );
}

/** Nest & Cut: the sheet shown, selecting pieces, the view, and Nest. */
function CutBar() {
  const { t } = useT();
  const layout = useStore(projectStore, s => activeLayout(s.project));
  const designs = useStore(projectStore, s => s.project.designs.length);
  const relayout = useStore(projectStore, s => s.project.layouts.length > 0);
  const sheetIndex = useStore(uiStore, s => s.sheet), snap = useStore(uiStore, s => s.snap), job = useStore(uiStore, s => s.job);
  const scale = useStore(sheetView, s => s.scale);
  const total = layout?.sheets.length ?? 0, index = Math.min(sheetIndex, Math.max(0, total - 1));
  const goSheet = (i: number) => uiStore.patch({ sheet: i, selected: [], highlightRow: null, playback: { ...uiStore.get().playback, position: 0, playing: false } });
  const nesting = job?.kind === 'nest';
  return (
    <>
      <Group label={t('sb.sheet')}>
        <IconButton icon="left" label={t('canvas.prev')} disabled={index <= 0} onClick={() => goSheet(index - 1)} testId="prev-sheet" />
        <span className="sheet-label" data-testid="sheet-label">{total ? t('canvas.sheetOf', { n: index + 1, total }) : '—'}</span>
        <IconButton icon="right" label={t('canvas.next')} disabled={index >= total - 1} onClick={() => goSheet(index + 1)} testId="next-sheet" />
      </Group>
      <Sep />
      <Group>
        <IconButton icon="selectAll" label={t('tool.selectAll')} disabled={!total} onClick={selectAllOnSheet} testId="select-all" />
        <IconButton icon="magnet" label={t('tool.snap', { mm: SNAP_MM })} active={snap} onClick={() => { uiStore.patch({ snap: !snap }); savePrefs(); }} testId="snap" />
      </Group>
      <Sep />
      <Group>
        <IconButton icon="minus" label={t('canvas.zoomOut')} onClick={() => zoomSheet(1 / 1.3)} testId="zoom-out" />
        <span className="pb-zoom" data-testid="zoom">{Math.round(scale * 100)}%</span>
        <IconButton icon="plus" label={t('canvas.zoomIn')} onClick={() => zoomSheet(1.3)} testId="zoom-in" />
        <IconButton icon="fit" label={t('canvas.fit')} onClick={fitSheet} testId="fit" />
      </Group>
      <Sep />
      <LayersMenu />
      <span className="pb-push" />
      {nesting ? (
        <span className="pb-running" role="status">
          <span className="sb-bar" aria-hidden="true"><i style={{ width: `${Math.max(4, Math.round(job.progress * 100))}%` }} /></span>
          <span>{t('pb.nesting')}</span>
          <button type="button" className="btn small" onClick={cancelJob} data-testid="pb-stop">{t('pb.stop')}</button>
        </span>
      ) : (
        <button type="button" className="btn small" disabled={!designs || !!job} onClick={() => void generate()} data-testid="pb-nest">
          <Icon name="nest" size={16} /><span>{t(relayout ? 'nest.again' : 'nest.go')}</span>
        </button>
      )}
    </>
  );
}

/** The bar under the top bar: the options of the tool in use, or the commands for what is selected. */
export function PropertyBar({ view }: { view: 'design' | 'cut' }) {
  const { t } = useT();
  return (
    <div className="propbar" role="toolbar" aria-label={t('design.toolbar')} data-testid="propbar" data-view={view} data-scroll-strip>
      {view === 'design' ? <DesignBar /> : <CutBar />}
    </div>
  );
}
