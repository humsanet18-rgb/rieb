import { useEffect, useId, useState } from 'react';
import { Inspector, InspectorSection, revealSection, useSections, type Preferred, type SectionsApi } from '../../app/Inspector';
import { LengthField, UnitSelect, useLength } from '../../app/units';
import { useT, type Key } from '../../app/i18n';
import { Icon } from '../../components/icons';
import { Check, IconButton, NumberField } from '../../components/ui';
import { editable, findTop, rotationOf, selectionBBox, walk } from '../../engines/vector-engine/document';
import { nodeCount } from '../../engines/vector-engine/path';
import type { VItem, VStyle } from '../../engines/vector-engine/types';
import { projectStore } from '../../stores/project-store';
import { useStore } from '../../stores/store';
import { goView } from '../../stores/ui-store';
import {
  activateLayer, deleteLayer, docOf, newLayer, pageFromSheet, renameItem, rotateSelection, selectionToLayer, setLayer, setPage, setSelectionBox,
  skewSelection, styleSelection
} from './actions';
import { command, isEnabled } from './commands';
import { designStore, saveDesignPrefs, type DesignState } from './design-store';
import { useCommandStates } from './MenuBar';
import { editTextItem } from './text-tool';
import { ArrangePanel } from './ArrangePanel';
import { CheckPanel } from './CheckPanel';
import { CmdButton, TextToolPanel } from './ToolPanels';
import { textStore } from '../text/text-store';

const r2 = (n: number) => Math.round(n * 100) / 100;

/** A text box that changes the document once, when the operator leaves it or presses Enter. */
function NameField({ label, value, onCommit, testId }: { label: string; value: string; onCommit: (v: string) => void; testId?: string }) {
  const id = useId();
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const commit = () => { const v = text.trim(); if (v && v !== value) onCommit(v.slice(0, 120)); else setText(value); };
  return (
    <div className="field wide">
      <label htmlFor={id}>{label}</label>
      <input id={id} type="text" value={text} maxLength={120} data-testid={testId}
        onChange={e => setText(e.target.value)} onBlur={commit} onKeyDown={e => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setText(value); }} />
    </div>
  );
}

function stats(items: VItem[]) {
  let paths = 0, nodes = 0, open = 0, closed = 0;
  for (const { item: i } of walk(items)) {
    if (i.type !== 'path') continue;
    paths++;
    nodes += nodeCount(i.subpaths);
    for (const s of i.subpaths) if (s.closed) closed++; else open++;
  }
  return { paths, nodes, open, closed };
}

/** The selected objects that can be edited, and their combined box. */
export function useSelection() {
  const doc = useStore(projectStore, s => docOf(s.project));
  const raw = useStore(designStore, s => s.selected);
  const ids = editable(doc, raw), items = ids.map(id => findTop(doc, id)?.item).filter((i): i is VItem => !!i);
  return { doc, ids, items, box: items.length ? selectionBBox(doc, ids) : null };
}

/** A row of commands as icon buttons, each named in its tooltip. */
function IconCmds({ ids, label }: { ids: string[]; label: string }) {
  const { t } = useT();
  useCommandStates(ids);
  return (
    <div className="icon-row" role="group" aria-label={label}>
      {ids.map(id => {
        const c = command(id);
        if (!c) return null;
        return (
          <button key={id} type="button" className={'tb-btn' + (c.checked?.() ? ' on' : '')} disabled={!isEnabled(c)} onClick={c.run} data-tip={t(c.label)} data-keys={c.keys}
            aria-label={t(c.label)} data-testid={`prop-${id}`}>
            <Icon name={c.icon ?? 'more'} />
          </button>
        );
      })}
    </div>
  );
}

/** X, Y, width and height of the selection, in the chosen unit, with the lock on the proportions. */
function SizeFields() {
  const { t } = useT();
  const { box } = useSelection();
  const [ratio, setRatio] = useState(true);
  if (!box) return null;
  return (
    <>
      <div className="field-grid">
        <LengthField label={t('design.props.x')} value={r2(box.x0)} step={1} onChange={v => v !== null && setSelectionBox({ x: v }, ratio)} testId="design-prop-x" />
        <LengthField label={t('design.props.y')} value={r2(box.y0)} step={1} onChange={v => v !== null && setSelectionBox({ y: v }, ratio)} testId="design-prop-y" />
        <LengthField label={t('design.props.w')} value={r2(box.x1 - box.x0)} min={0.01} step={1} onChange={v => v !== null && setSelectionBox({ w: v }, ratio)} testId="design-prop-w" />
        <LengthField label={t('design.props.h')} value={r2(box.y1 - box.y0)} min={0.01} step={1} onChange={v => v !== null && setSelectionBox({ h: v }, ratio)} testId="design-prop-h" />
      </div>
      <Check label={t('design.props.ratio')} checked={ratio} onChange={setRatio} testId="design-prop-ratio" />
    </>
  );
}

/** Typed turning and slanting, and grouping. Quarter turns and mirrors are commands on the property bar. */
function TransformFields() {
  const { t } = useT();
  const { items } = useSelection();
  const advanced = useStore(designStore, s => s.mode === 'advanced');
  const [angle, setAngle] = useState(15);
  const [ax, setAx] = useState(0), [ay, setAy] = useState(0);
  const one = items.length === 1 ? items[0] : null;
  return (
    <>
      {one && <p className="muted" data-testid="design-prop-angle">{t('design.props.angle', { n: r2(rotationOf(one)) })}</p>}
      <div className="field-grid">
        <NumberField label={t('design.props.rotateBy')} value={angle} min={-360} max={360} step={1} onChange={v => v !== null && setAngle(v)} testId="design-prop-rotate" />
        <div className="field btn-field">
          <button type="button" className="btn" onClick={() => rotateSelection(angle)} data-testid="design-rotate-apply"><Icon name="rotate" size={16} />{t('design.props.rotate')}</button>
        </div>
      </div>
      {advanced && (
        <div className="field-grid">
          <NumberField label={t('design.props.skewX')} value={ax} min={-80} max={80} onChange={v => v !== null && setAx(v)} testId="design-prop-skewx" />
          <NumberField label={t('design.props.skewY')} value={ay} min={-80} max={80} onChange={v => v !== null && setAy(v)} testId="design-prop-skewy" />
          <div className="field btn-field wide">
            <button type="button" className="btn" disabled={!ax && !ay} onClick={() => skewSelection(ax, ay)} data-testid="design-skew-apply">{t('design.props.skew')}</button>
          </div>
        </div>
      )}
      <div className="btn-row"><CmdButton id="object.group" /><CmdButton id="object.ungroup" /></div>
    </>
  );
}

/** The page: its size, Page = foam sheet, and the unit lengths are typed in. */
function PageFields() {
  const { t } = useT();
  const page = useStore(projectStore, s => docOf(s.project).page);
  const sheetW = useStore(projectStore, s => s.project.settings.sheetW), sheetH = useStore(projectStore, s => s.project.settings.sheetH);
  const L = useLength();
  return (
    <>
      <div className="field-grid">
        <LengthField label={t('design.page.w')} value={page.w} min={1} max={100000} onChange={v => v !== null && setPage(v, page.h)} testId="design-page-w" />
        <LengthField label={t('design.page.h')} value={page.h} min={1} max={100000} onChange={v => v !== null && setPage(page.w, v)} testId="design-page-h" />
      </div>
      <button type="button" className="btn block" disabled={page.w === sheetW && page.h === sheetH} onClick={pageFromSheet} data-testid="design-page-sheet">
        <Icon name="ruler" size={16} />{t('design.page.fromSheet', { w: L.fmt(sheetW, 0), h: L.fmt(sheetH, 0) }).replace(' mm', ` ${L.unit}`)}
      </button>
      <label className="field inline-field"><span>{t('units.label')}</span><UnitSelect testId="unit-select" label={t('units.label')} /></label>
    </>
  );
}

const setDesign = (part: Partial<DesignState>) => { designStore.patch(part); saveDesignPrefs(); };

/** Grid, rulers and snapping, and how far duplicates and arrow keys move. Beginner or advanced mode is in Options. */
function GridFields() {
  const { t } = useT();
  const d = useStore(designStore, x => x);
  return (
    <>
      <div className="check-row-inline">
        <Check label={t('design.cmd.grid')} checked={d.grid} onChange={grid => setDesign({ grid })} testId="dock-grid" />
        <Check label={t('design.cmd.rulers')} checked={d.rulers} onChange={rulers => setDesign({ rulers })} testId="dock-rulers" />
        <Check label={t('design.cmd.snap')} checked={d.snap} onChange={snap => setDesign({ snap })} testId="dock-snap" />
      </div>
      <div className="field-grid">
        <LengthField label={t('design.opt.grid')} value={d.gridMm} min={1} max={100} onChange={v => v !== null && setDesign({ gridMm: v })} testId="opt-grid" />
        <LengthField label={t('design.opt.nudge')} value={d.nudge} min={0} max={1000} onChange={v => v !== null && setDesign({ nudge: v })} testId="opt-nudge" />
      </div>
    </>
  );
}

/** The selection's name and what it is made of. */
function ObjectFields() {
  const { t } = useT();
  const { items } = useSelection();
  const one = items.length === 1 ? items[0] : null, st = stats(items);
  return (
    <>
      {one ? <NameField label={t('design.props.name')} value={one.name} onCommit={v => renameItem(one.id, v)} testId="design-prop-name" />
        : <p className="props-multi"><strong>{t('design.props.many', { n: items.length })}</strong></p>}
      <p className="muted props-kind" data-testid="design-prop-kind">
        {one ? t(one.type === 'group' ? 'design.kind.group' : (`design.shape.${one.kind}` as Key)) : ''}
        {' · '}{t('design.props.nodes', { n: st.nodes })}{' · '}{t('design.props.contours', { n: st.closed + st.open })}
      </p>
      {st.open > 0 && <p className="notice warn" data-testid="design-open-note"><Icon name="warn" size={16} />{t('design.props.openNote', { n: st.open })}</p>}
      <StyleFields />
    </>
  );
}

const FILL_DEFAULT = '#5b8bd9', STROKE_DEFAULT = '#1d3f7a';

function ColorRow({ label, value, fallback, onChange, testId }: { label: string; value: string | null | undefined; fallback: string; onChange: (v: string | null) => void; testId: string }) {
  const { t } = useT();
  const id = useId();
  const mixed = value === undefined;
  return (
    <div className="color-row">
      <label htmlFor={id}>{label}</label>
      <input id={id} type="color" value={value ?? fallback} disabled={value === null} onChange={e => onChange(e.target.value)} data-testid={`${testId}-color`} />
      <Check label={t('design.style.none')} checked={value === null} onChange={none => onChange(none ? null : fallback)} testId={`${testId}-none`} />
      {mixed && <span className="muted">{t('design.style.mixed')}</span>}
    </div>
  );
}

function StyleFields() {
  const { t } = useT();
  const { items } = useSelection();
  const paths: VStyle[] = [];
  for (const { item: i } of walk(items)) if (i.type === 'path') paths.push(i.style);
  if (!paths.length) return null;
  const same = <K extends keyof VStyle>(k: K): VStyle[K] | undefined => (paths.every(p => p[k] === paths[0][k]) ? paths[0][k] : undefined);
  const width = same('strokeWidth');
  return (
    <div className="sub-block" aria-label={t('ins.style')}>
      <ColorRow label={t('design.style.fill')} value={same('fill')} fallback={FILL_DEFAULT} onChange={fill => styleSelection({ fill })} testId="design-fill" />
      <ColorRow label={t('design.style.stroke')} value={same('stroke')} fallback={STROKE_DEFAULT} onChange={stroke => styleSelection({ stroke })} testId="design-stroke" />
      <LengthField label={t('design.style.width')} value={width ?? null} optional min={0} max={50} step={0.1} onChange={v => v !== null && styleSelection({ strokeWidth: v })} testId="design-stroke-width" />
      <p className="hint small">{t('design.style.note')}</p>
    </div>
  );
}

function LayerFields() {
  const { t } = useT();
  const doc = useStore(projectStore, s => docOf(s.project));
  const hasSel = useStore(designStore, s => s.selected.length > 0);
  const layers = [...doc.layers].reverse();
  return (
    <>
      <ul className="layer-list" data-testid="design-layers">
        {layers.map(l => {
          const active = l.id === doc.activeLayerId;
          return (
            <li key={l.id} className={active ? 'on' : ''} data-testid={`design-layer-${l.name}`}>
              <button type="button" className="icon-btn" aria-pressed={l.visible} data-tip={t(l.visible ? 'design.layer.hide' : 'design.layer.show')} aria-label={t(l.visible ? 'design.layer.hide' : 'design.layer.show')}
                onClick={() => setLayer(l.id, { visible: !l.visible })} data-testid="layer-visible"><Icon name={l.visible ? 'eye' : 'eyeOff'} size={16} /></button>
              <button type="button" className="icon-btn" aria-pressed={l.locked} data-tip={t(l.locked ? 'design.layer.unlock' : 'design.layer.lock')} aria-label={t(l.locked ? 'design.layer.unlock' : 'design.layer.lock')}
                onClick={() => setLayer(l.id, { locked: !l.locked })} data-testid="layer-lock"><Icon name={l.locked ? 'lock' : 'unlock'} size={16} /></button>
              <button type="button" className="layer-name" aria-current={active ? 'true' : undefined} onClick={() => activateLayer(l.id)} data-tip={t('design.layer.activate')}>
                {l.name} <span className="muted">({l.items.length})</span>
              </button>
              {hasSel && !active && <button type="button" className="icon-btn" data-tip={t('design.layer.moveHere')} aria-label={t('design.layer.moveHere')}
                onClick={() => selectionToLayer(l.id)} data-testid="layer-move"><Icon name="arrowRight" size={16} /></button>}
              {doc.layers.length > 1 && <button type="button" className="icon-btn" data-tip={t('design.layer.delete')} aria-label={t('design.layer.delete')}
                onClick={() => deleteLayer(l.id)} data-testid="layer-delete"><Icon name="trash" size={16} /></button>}
            </li>
          );
        })}
      </ul>
      <div className="btn-row">
        <button type="button" className="btn small" onClick={newLayer} data-testid="design-layer-add"><Icon name="plus" size={16} />{t('design.cmd.newLayer')}</button>
      </div>
      <NameField label={t('design.layer.rename')} value={doc.layers.find(l => l.id === doc.activeLayerId)?.name ?? ''} onCommit={v => setLayer(doc.activeLayerId, { name: v })} testId="design-layer-name" />
    </>
  );
}

/** Aligning and spacing what is selected, centring it on the page, and arranging letters in rows. */
function AlignFields() {
  const { t } = useT();
  return (
    <>
      <IconCmds ids={['arrange.alignLeft', 'arrange.alignCenter', 'arrange.alignRight', 'arrange.alignTop', 'arrange.alignMiddle', 'arrange.alignBottom', 'arrange.distributeH', 'arrange.distributeV']}
        label={t('ins.align')} />
      <div className="btn-row"><CmdButton id="arrange.centerPage" /><CmdButton id="layout.arrange" /></div>
    </>
  );
}

/** Welding, splitting and cleaning curves for cutting. */
function CurveFields() {
  const { t } = useT();
  return (
    <>
      <div className="btn-grid">
        <CmdButton id="vector.join" /><CmdButton id="vector.separate" /><CmdButton id="vector.clean" />
        <CmdButton id="path.combine" /><CmdButton id="path.breakApart" /><CmdButton id="path.reverse" />
      </div>
      <p className="hint small">{t('design.join.hint')}</p>
    </>
  );
}

/** For text curves: what they were typed as, and opening them as text again. */
function TextSourceFields({ item }: { item: VItem }) {
  const { t } = useT();
  const L = useLength();
  const fonts = useStore(textStore, s => s.fonts);
  if (item.type !== 'path' || !item.text) return null;
  const src = item.text, font = fonts.find(f => f.id === src.font)?.label ?? src.font;
  return (
    <>
      <p className="muted khmer-line" data-testid="design-text-source">{t('ins.text.source', { text: src.text.replace(/\s+/g, ' ').slice(0, 40), font, glyph: src.refGlyph, h: L.show(src.refHeight) })}</p>
      <button type="button" className="btn block" onClick={() => editTextItem(item.id)} data-testid="design-prop-edit-text"><Icon name="text" size={16} />{t('tt.editText')}</button>
    </>
  );
}

/** What the page or the selection becomes: pieces for nesting, after a check. */
function CncFields({ selection }: { selection: boolean }) {
  const { t } = useT();
  const objects = useStore(projectStore, s => docOf(s.project).layers.reduce((n, l) => n + l.items.length, 0));
  const pieces = useStore(projectStore, s => s.project.designs.reduce((n, d) => n + d.qty * d.parts.length, 0));
  return (
    <>
      <p className="muted" data-testid="design-cnc-summary">{t('ins.cnc.summary', { n: objects, pieces })}</p>
      <div className="btn-col">
        <CmdButton id="cnc.check" testId="design-prop-check" />
        <CmdButton id="cnc.send" primary testId="design-prop-send" label={selection ? 'ins.cnc.sendSel' : 'ins.cnc.sendPage'} />
        <button type="button" className="btn" onClick={() => goView('cut')} data-testid="design-open-cut"><Icon name="nest" size={16} />{t('ins.cnc.open')}</button>
      </div>
      <p className="hint small">{t('ins.cnc.hint')}</p>
    </>
  );
}

/**
 * What Properties shows: the Text tool's text, the selection, or the document. A drawing tool's own settings are on the
 * property bar, so with a drawing tool Properties shows the selection or the document as with the Pick tool.
 */
type Context = 'none' | 'text' | 'sel';
// A selection opens what it is and its size: the two things read first, as on CorelDRAW's property bar.
const PREFERRED: Record<Context, Preferred> = { none: 'document', text: 'text', sel: ['object', 'size'] };
const contextOf = (tool: string, selected: number): Context => (tool === 'text' ? 'text' : selected ? 'sel' : 'none');

/** Opens a section of the Design Properties from a menu or button, in the context that shows it. */
export function revealDesignSection(id: string): void {
  const s = designStore.get(), ctx = contextOf(s.tool, s.selected.length);
  revealSection(`design:${ctx}`, id, PREFERRED[ctx]);
}

function SelectionSections({ api, items }: { api: SectionsApi; items: VItem[] }) {
  const { t } = useT();
  const text = items.length === 1 && items[0].type === 'path' && items[0].text ? items[0] : null;
  return (
    <>
      <InspectorSection api={api} id="object" title={t('ins.object')} icon="pointer" testId="props-object"><ObjectFields /></InspectorSection>
      {text && <InspectorSection api={api} id="textcurves" title={t('ins.textCurves')} icon="text"><TextSourceFields item={text} /></InspectorSection>}
      <InspectorSection api={api} id="size" title={t('ins.size')} icon="ruler" testId="props-size"><SizeFields /></InspectorSection>
      <InspectorSection api={api} id="transform" title={t('ins.transform')} icon="rotate" testId="props-transform"><TransformFields /></InspectorSection>
      <InspectorSection api={api} id="align" title={t('ins.align')} icon="alignCenter" testId="props-align"><AlignFields /></InspectorSection>
      <InspectorSection api={api} id="curves" title={t('ins.curves')} icon="weld" testId="props-curves"><CurveFields /></InspectorSection>
      <InspectorSection api={api} id="layers" title={t('ins.layers')} icon="layers" testId="props-layers"><LayerFields /></InspectorSection>
      <InspectorSection api={api} id="cnc" title={t('ins.cnc')} icon="send" testId="props-output"><CncFields selection /></InspectorSection>
    </>
  );
}

/** Arrange letters or Check before cutting, opened from a menu: shown first, with a close button. */
function TaskSection({ api }: { api: SectionsApi }) {
  const { t } = useT();
  const task = useStore(designStore, s => s.panel);
  if (task !== 'arrange' && task !== 'check') return null;
  const close = <IconButton icon="close" label={t('ins.close')} onClick={() => designStore.patch({ panel: null })} testId="task-close" />;
  return task === 'arrange'
    ? <InspectorSection api={api} id="arrange" title={t('ar.title')} icon="arrange" actions={close} testId="arrange-section"><ArrangePanel /></InspectorSection>
    : <InspectorSection api={api} id="check" title={t('chk.title')} icon="check" actions={close} testId="check-section"><CheckPanel /></InspectorSection>;
}

/**
 * The Properties panel of the Design view. It shows what applies now: the page and document with nothing selected,
 * the text with the Text tool, and the selection's object, position and size, transform, alignment, curves, layers and
 * CNC sections. The most relevant sections open by default; the rest stay folded.
 */
export function DesignInspector() {
  const { t } = useT();
  const tool = useStore(designStore, s => s.tool);
  const task = useStore(designStore, s => s.panel);
  const { items } = useSelection();
  const ctx = contextOf(tool, items.length);
  const api = useSections(`design:${ctx}`, PREFERRED[ctx]);
  // A task opened from a menu comes first and open.
  useEffect(() => { if (task === 'arrange' || task === 'check') revealSection(`design:${ctx}`, task, PREFERRED[ctx]); }, [task, ctx]);
  const one = items.length === 1 ? items[0] : null;
  const title = ctx === 'text' ? t('ins.ctx.text') : one ? one.name : items.length ? t('pb.objects', { n: items.length }) : t('shell.props');
  const sub = ctx === 'none' ? t('ins.ctx.none') : ctx === 'sel' && one ? t(one.type === 'group' ? 'design.kind.group' : (`design.shape.${one.kind}` as Key)) : undefined;
  return (
    <Inspector view="design" title={title} subtitle={sub}>
      <TaskSection api={api} />
      {ctx === 'text' && <InspectorSection api={api} id="text" title={t('ins.text')} icon="text" testId="props-text"><TextToolPanel /></InspectorSection>}
      {ctx === 'sel' && <SelectionSections api={api} items={items} />}
      {ctx === 'none' && (
        <>
          <InspectorSection api={api} id="document" title={t('ins.document')} icon="file" testId="props-document"><PageFields /></InspectorSection>
          <InspectorSection api={api} id="grid" title={t('ins.grid')} icon="grid"><GridFields /></InspectorSection>
          <InspectorSection api={api} id="layers" title={t('ins.layers')} icon="layers" testId="props-layers"><LayerFields /></InspectorSection>
          <InspectorSection api={api} id="cnc" title={t('ins.cnc')} icon="send" testId="props-output"><CncFields selection={false} /></InspectorSection>
        </>
      )}
    </Inspector>
  );
}
