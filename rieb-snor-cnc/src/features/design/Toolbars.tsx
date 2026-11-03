import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { UnitSelect, useLength } from '../../app/units';
import { useT, type Key } from '../../app/i18n';
import { Icon, type IconName } from '../../components/icons';
import { editable, findTop, selectionBBox } from '../../engines/vector-engine/document';
import { projectStore } from '../../stores/project-store';
import { Store, useStore } from '../../stores/store';
import { uiStore } from '../../stores/ui-store';
import { docOf, pageFromSheet, setPage, setSelectionBox } from './actions';
import { command, isEnabled } from './commands';
import { designStore, saveDesignPrefs, type DesignState, type DesignTool } from './design-store';
import { useCommandStates, visibleItems } from './MenuBar';
import { convertToCurves, editTextItem, refreshPreview, startTextTool, textTool } from './text-tool';
import { FontPicker, useTextFontStyle } from '../text/FontPicker';
import { editText, inputKey, MAX_HEIGHT, MIN_HEIGHT, textProblems, textStore } from '../text/text-store';

export interface ToolDef { id: DesignTool; icon: IconName; label: Key; keys: string; advanced?: boolean }

/** Canvas tools: each changes what a press on the canvas does. */
export const TOOL_GROUPS: { id: string; label: Key; tools: ToolDef[] }[] = [
  { id: 'select', label: 'design.tools.select', tools: [
    { id: 'pick', icon: 'pointer', label: 'design.tool.pick', keys: 'V' },
    { id: 'move', icon: 'move', label: 'design.tool.move', keys: 'M' },
    { id: 'text', icon: 'text', label: 'tt.tool', keys: 'F8' },
    { id: 'pan', icon: 'hand', label: 'design.tool.pan', keys: 'H' },
    { id: 'zoom', icon: 'zoom', label: 'design.tool.zoom', keys: 'Z' },
    { id: 'measure', icon: 'ruler', label: 'design.tool.measure', keys: 'U' }
  ] },
  { id: 'shapes', label: 'design.tools.shapes', tools: [
    { id: 'rect', icon: 'square', label: 'design.tool.rect', keys: 'F6' },
    { id: 'ellipse', icon: 'circle', label: 'design.tool.ellipse', keys: 'F7' },
    { id: 'polygon', icon: 'hexagon', label: 'design.tool.polygon', keys: 'Y' },
    { id: 'star', icon: 'star', label: 'design.tool.star', keys: 'S' },
    { id: 'spiral', icon: 'spiral', label: 'design.tool.spiral', keys: 'A', advanced: true },
    { id: 'grid', icon: 'grid', label: 'design.tool.grid', keys: 'D', advanced: true }
  ] },
  { id: 'lines', label: 'design.tools.lines', tools: [
    { id: 'line', icon: 'line', label: 'design.tool.line', keys: 'N' },
    { id: 'polyline', icon: 'polyline', label: 'design.tool.polyline', keys: 'Q' },
    { id: 'freehand', icon: 'pencil', label: 'design.tool.freehand', keys: 'F5' }
  ] }
];
export const TOOL_DEFS = TOOL_GROUPS.flatMap(g => g.tools);

export function setTool(tool: DesignTool): void {
  if (tool === 'text') { startTextTool('text'); return; }
  designStore.patch({ tool, menu: null });
}

/** The main toolbar: the commands the operator chose, in their order. */
export function MainToolbar() {
  const { t } = useT();
  const ids = useStore(designStore, s => s.toolbar);
  const advanced = useStore(designStore, s => s.mode === 'advanced');
  useCommandStates(ids);
  return (
    <div className="main-toolbar" role="toolbar" aria-label={t('design.toolbar')} data-testid="design-toolbar" data-scroll-strip>
      {visibleItems(ids, advanced).map((c, k) => {
        if (c === '|') return <span key={`s${k}`} className="tb-sep" aria-hidden="true" />;
        const label = t(c.label), checked = c.checked?.();
        return (
          <button key={c.id} type="button" className={'tb-btn' + (checked ? ' on' : '')} disabled={!isEnabled(c)} aria-pressed={c.checked ? !!checked : undefined}
            title={c.keys ? `${label} (${c.keys})` : label} aria-label={label} onClick={c.run} data-testid={`tb-${c.id}`}>
            <Icon name={c.icon ?? 'more'} />
          </button>
        );
      })}
      <span className="tb-sep" aria-hidden="true" />
      <button type="button" className="tb-btn" title={t('design.cmd.customize')} aria-label={t('design.cmd.customize')}
        onClick={() => uiStore.patch({ dialog: { design: 'customize' } })} data-testid="tb-customize">
        <Icon name="sliders" />
      </button>
    </div>
  );
}

/**
 * The toolbox, laid out like CorelDRAW's and Photoshop's: one column of slots, one per kind of tool. A slot with a small
 * corner arrow holds related tools; press and hold it, right-click it or click the arrow to choose another. The slot then
 * shows the tool last used from it. Commands are not here: they are on the property bar, which follows the selection.
 */
export const TOOL_SLOTS: { id: string; label: Key; tools: DesignTool[] }[] = [
  { id: 'pick', label: 'design.tools.select', tools: ['pick', 'move'] },
  { id: 'zoom', label: 'design.tool.zoom', tools: ['zoom', 'pan', 'measure'] },
  { id: 'freehand', label: 'design.tools.lines', tools: ['freehand', 'line', 'polyline'] },
  { id: 'rect', label: 'design.tool.rect', tools: ['rect'] },
  { id: 'ellipse', label: 'design.tool.ellipse', tools: ['ellipse'] },
  { id: 'polygon', label: 'design.tools.shapes', tools: ['polygon', 'star', 'spiral', 'grid'] },
  { id: 'text', label: 'tt.tool', tools: ['text'] }
];

/** The tool each slot shows: the last one used from it. Kept for the session, like the original programs. */
const slotStore = new Store<Record<string, DesignTool>>({});
designStore.subscribe(() => {
  const tool = designStore.get().tool, slot = TOOL_SLOTS.find(s => s.tools.includes(tool));
  if (slot && slotStore.get()[slot.id] !== tool) slotStore.patch({ [slot.id]: tool });
});

function Flyout({ slot, at, onClose }: { slot: (typeof TOOL_SLOTS)[number]; at: { x: number; y: number }; onClose: () => void }) {
  const { t } = useT();
  const current = useStore(designStore, s => s.tool);
  const advanced = useStore(designStore, s => s.mode === 'advanced');
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('[aria-checked="true"], button')?.focus();
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', key, true);
    return () => { document.removeEventListener('pointerdown', away, true); document.removeEventListener('keydown', key, true); };
  }, [onClose]);
  return (
    <div ref={ref} className="tool-flyout" role="menu" aria-label={t(slot.label)} style={{ left: at.x, top: at.y }} data-testid={`flyout-${slot.id}`}>
      {slot.tools.map(id => TOOL_DEFS.find(d => d.id === id)!).filter(d => advanced || !d.advanced).map(d => (
        <button key={d.id} type="button" role="menuitemradio" aria-checked={current === d.id} className={current === d.id ? 'on' : ''}
          onClick={() => { setTool(d.id); onClose(); }} data-testid={`flyout-tool-${d.id}`}>
          <Icon name={d.icon} size={18} /><span>{t(d.label)}</span><kbd>{d.keys}</kbd>
        </button>
      ))}
    </div>
  );
}

function Slot({ slot }: { slot: (typeof TOOL_SLOTS)[number] }) {
  const { t } = useT();
  const current = useStore(designStore, s => s.tool);
  const advanced = useStore(designStore, s => s.mode === 'advanced');
  const remembered = useStore(slotStore, s => s[slot.id]);
  const [open, setOpen] = useState<{ x: number; y: number } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const hold = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const tools = slot.tools.filter(id => advanced || !TOOL_DEFS.find(d => d.id === id)!.advanced);
  const shown = tools.includes(current) ? current : remembered && tools.includes(remembered) ? remembered : tools[0];
  const def = TOOL_DEFS.find(d => d.id === shown)!, on = slot.tools.includes(current), more = tools.length > 1;
  const label = t(def.label);
  const show = () => { const r = btn.current!.getBoundingClientRect(); setOpen({ x: r.right + 4, y: r.top }); };
  const close = useCallback(() => { setOpen(null); btn.current?.focus(); }, []);
  return (
    <div className="tool-slot">
      <button ref={btn} type="button" className={'tool-btn' + (on ? ' on' : '')} aria-pressed={on} title={`${label} (${def.keys})${more ? ' — ' + t('tb.flyoutHint') : ''}`}
        aria-label={label} aria-haspopup={more ? 'menu' : undefined} aria-expanded={more ? !!open : undefined}
        onClick={() => setTool(shown)} onContextMenu={e => { if (more) { e.preventDefault(); show(); } }}
        onPointerDown={() => { if (more) hold.current = setTimeout(show, 450); }} onPointerUp={() => clearTimeout(hold.current)} onPointerLeave={() => clearTimeout(hold.current)}
        onKeyDown={e => { if (more && (e.key === 'ArrowRight' || (e.key === 'ArrowDown' && e.altKey))) { e.preventDefault(); show(); } }}
        data-testid={`tool-${shown}`}>
        <Icon name={def.icon} />
      </button>
      {more && (
        <button type="button" className="slot-more" tabIndex={-1} aria-label={t('tb.moreTools', { name: t(slot.label) })} onClick={show} data-testid={`toolslot-${slot.id}`}>
          <svg viewBox="0 0 6 6" aria-hidden="true"><path d="M6 0V6H0Z" /></svg>
        </button>
      )}
      {open && <Flyout slot={slot} at={open} onClose={close} />}
    </div>
  );
}

/** The toolbox down the left side. */
export function Toolbox() {
  const { t } = useT();
  return (
    <div className="toolbox" role="toolbar" aria-orientation="vertical" aria-label={t('design.toolbox')} data-testid="design-toolbox">
      {TOOL_SLOTS.map((s, i) => (
        <Fragment key={s.id}>
          {(i === 2 || i === 6) && <span className="toolbox-sep" aria-hidden="true" />}
          <Slot slot={s} />
        </Fragment>
      ))}
    </div>
  );
}

type Option = { key: keyof Pick<DesignState, 'sides' | 'points' | 'inner' | 'turns' | 'cols' | 'rows'>; label: Key; min: number; max: number; step: number; pct?: boolean };
const OPTIONS: Partial<Record<DesignTool, Option[]>> = {
  polygon: [{ key: 'sides', label: 'design.opt.sides', min: 3, max: 64, step: 1 }],
  star: [{ key: 'points', label: 'design.opt.points', min: 3, max: 64, step: 1 }, { key: 'inner', label: 'design.opt.inner', min: 5, max: 95, step: 5, pct: true }],
  spiral: [{ key: 'turns', label: 'design.opt.turns', min: 1, max: 30, step: 1 }],
  grid: [{ key: 'cols', label: 'design.opt.cols', min: 1, max: 50, step: 1 }, { key: 'rows', label: 'design.opt.rows', min: 1, max: 50, step: 1 }]
};
const HINTS: Partial<Record<DesignTool, Key>> = {
  pick: 'design.hint.pick', move: 'design.hint.move', text: 'tt.hint', pan: 'design.hint.pan', zoom: 'design.hint.zoom', measure: 'design.hint.measure', rect: 'design.hint.shape', ellipse: 'design.hint.shape', polygon: 'design.hint.shape',
  star: 'design.hint.shape', spiral: 'design.hint.shape', grid: 'design.hint.shape', line: 'design.hint.line', polyline: 'design.hint.polyline', freehand: 'design.hint.freehand'
};

/** A number on the property bar. It changes the design once, when the operator presses Enter or leaves the box. */
function BarNum({ label, value, onCommit, min, max, step = 1, testId, unit = 'mm', length }: {
  label: string; value: number; onCommit: (v: number) => void; min: number; max: number; step?: number; testId: string; unit?: string;
  /** A length: `value`, `min` and `max` are in mm and the person types in the chosen unit. */
  length?: boolean;
}) {
  const L = useLength(), k = length ? L.scale : 1;
  if (length) { label = L.label(label); min /= k; max /= k; step /= k; value /= k; }
  const shown = String(Math.round(value * 1000) / 1000);
  const [text, setText] = useState(shown);
  useEffect(() => setText(shown), [shown]);
  const commit = () => {
    const n = Number(text);
    if (text.trim() !== '' && Number.isFinite(n) && n >= min && n <= max) { if (n !== value) onCommit(+(n * k).toFixed(4)); } else setText(shown);
  };
  return (
    <label className="opt">
      <span>{label}</span>
      <input type="number" inputMode="decimal" min={min} max={max} step={step} value={text} onChange={e => setText(e.target.value)} onBlur={commit}
        onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setText(shown); }} data-testid={testId} />
      {unit && <small className="opt-unit">{unit}</small>}
    </label>
  );
}

/** A command as an icon on the property bar. */
function BarCmd({ id, label }: { id: string; label?: Key }) {
  const { t } = useT();
  const c = command(id);
  if (!c) return null;
  const name = t(label ?? c.label);
  return (
    <button type="button" className={'tb-btn' + (c.checked?.() ? ' on' : '')} disabled={!isEnabled(c)} onClick={c.run} title={c.keys ? `${name} (${c.keys})` : name} aria-label={name} data-testid={`pb-${id}`}>
      <Icon name={c.icon ?? 'more'} />
    </button>
  );
}

const Sep = () => <span className="tb-sep" aria-hidden="true" />;

const SELECTION_CMDS = ['object.rotateCcw', 'object.rotateCw', 'object.flipH', 'object.flipV', 'vector.join', 'vector.separate', 'vector.clean', 'path.combine',
  'path.breakApart', 'layout.align', 'arrange.distributeH', 'layout.arrange', 'cnc.send'];

/** Pick tool with something selected: where it is, how big, and what can be done to it — like CorelDRAW's property bar. */
function SelectionBar({ ids }: { ids: string[] }) {
  const { t } = useT();
  const doc = useStore(projectStore, s => docOf(s.project));
  const [ratio, setRatio] = useState(true);
  useCommandStates(SELECTION_CMDS);
  const box = selectionBBox(doc, ids);
  const one = ids.length === 1 ? findTop(doc, ids[0])?.item : null;
  if (!box) return null;
  return (
    <>
      <BarNum label="X" value={box.x0} min={-100000} max={100000} testId="pb-x" length onCommit={v => setSelectionBox({ x: v }, ratio)} />
      <BarNum label="Y" value={box.y0} min={-100000} max={100000} testId="pb-y" length onCommit={v => setSelectionBox({ y: v }, ratio)} />
      <BarNum label={t('design.props.w')} value={box.x1 - box.x0} min={0.01} max={100000} testId="pb-w" length unit="" onCommit={v => setSelectionBox({ w: v }, ratio)} />
      <BarNum label={t('design.props.h')} value={box.y1 - box.y0} min={0.01} max={100000} testId="pb-h" length unit="" onCommit={v => setSelectionBox({ h: v }, ratio)} />
      <button type="button" className={'tb-btn' + (ratio ? ' on' : '')} aria-pressed={ratio} onClick={() => setRatio(r => !r)} title={t('design.props.ratio')} aria-label={t('design.props.ratio')} data-testid="pb-ratio">
        <Icon name={ratio ? 'lock' : 'unlock'} />
      </button>
      <Sep />
      <BarCmd id="object.rotateCcw" /><BarCmd id="object.rotateCw" /><BarCmd id="object.flipH" /><BarCmd id="object.flipV" />
      <Sep />
      <BarCmd id="vector.join" /><BarCmd id="vector.separate" /><BarCmd id="vector.clean" /><BarCmd id="path.combine" /><BarCmd id="path.breakApart" />
      <Sep />
      <BarCmd id="layout.align" /><BarCmd id="arrange.distributeH" /><BarCmd id="layout.arrange" />
      <Sep />
      {one?.type === 'path' && one.text && (
        <button type="button" className="btn small" onClick={() => editTextItem(one.id)} data-testid="pb-edit-text"><Icon name="text" size={16} />{t('tt.editText')}</button>
      )}
      <button type="button" className="btn small primary" onClick={command('cnc.send')!.run} data-testid="pb-send"><Icon name="send" size={16} />{t('tt.addToNesting')}</button>
    </>
  );
}

/** Pick tool with nothing selected: the page and the grid, as in CorelDRAW. */
function PageBar() {
  const { t } = useT();
  const page = useStore(projectStore, s => docOf(s.project).page);
  const sheetW = useStore(projectStore, s => s.project.settings.sheetW), sheetH = useStore(projectStore, s => s.project.settings.sheetH);
  const gridMm = useStore(designStore, s => s.gridMm), nudge = useStore(designStore, s => s.nudge);
  return (
    <>
      <label className="opt"><span>{t('units.label')}</span><UnitSelect testId="pb-unit" label={t('units.label')} /></label>
      <BarNum label={t('design.page.w')} value={page.w} min={1} max={100000} testId="pb-page-w" length unit="" onCommit={v => setPage(v, page.h)} />
      <BarNum label={t('design.page.h')} value={page.h} min={1} max={100000} testId="pb-page-h" length unit="" onCommit={v => setPage(page.w, v)} />
      <button type="button" className="btn small" disabled={sheetW === page.w && sheetH === page.h} onClick={pageFromSheet}
        title={t('design.page.fromSheet', { w: sheetW, h: sheetH })} data-testid="pb-page-sheet">
        <Icon name="ruler" size={16} />{t('tb.pageSheet')}
      </button>
      <Sep />
      <BarNum label={t('design.opt.grid')} value={gridMm} min={1} max={100} testId="opt-grid" length unit="" onCommit={v => { designStore.patch({ gridMm: v }); saveDesignPrefs(); }} />
      <BarNum label={t('design.opt.nudge')} value={nudge} min={0} max={1000} testId="opt-nudge" length unit="" onCommit={v => { designStore.patch({ nudge: v }); saveDesignPrefs(); }} />
    </>
  );
}

/** Text tool: the type settings on the bar, as in CorelDRAW's text property bar. The text itself is typed in the panel. */
function TextBar() {
  const { t } = useT();
  const s = useStore(textStore, x => x);
  const fontStyle = useTextFontStyle();
  const busy = useStore(textTool, x => x.busy);
  const key = inputKey(s);
  useEffect(() => {
    const id = setTimeout(() => void refreshPreview(), 120);
    return () => clearTimeout(id);
  }, [key]);
  const problems = textProblems(s);
  return (
    <>
      <label className="opt">
        <span>{t('tt.font')}</span>
        <FontPicker testId="pb-font" compact browse />
      </label>
      <BarNum label={t('tt.height')} value={s.refHeight} min={MIN_HEIGHT} max={MAX_HEIGHT} testId="pb-height" length unit="" onCommit={v => editText({ refHeight: v })} />
      <label className="opt">
        <span>{t('tt.refGlyph')}</span>
        <input type="text" className="glyph-input small" style={fontStyle} value={s.refGlyph} maxLength={4} lang="km" onChange={e => editText({ refGlyph: e.target.value })} data-testid="pb-glyph" />
      </label>
      <Sep />
      {(['left', 'center', 'right'] as const).map(a => (
        <button key={a} type="button" className={'tb-btn' + (s.align === a ? ' on' : '')} aria-pressed={s.align === a} onClick={() => editText({ align: a })}
          title={t(`text.align.${a}`)} aria-label={t(`text.align.${a}`)} data-testid={`pb-align-${a}`}>
          <Icon name={a === 'left' ? 'alignLeft' : a === 'right' ? 'alignRight' : 'alignCenter'} />
        </button>
      ))}
      <BarNum label={t('tt.lineGap')} value={s.lineGap} min={0} max={1000} testId="pb-linegap" length unit="" onCommit={v => editText({ lineGap: v })} />
      <Sep />
      <button type="button" className="btn small primary" disabled={!!problems.text || !!problems.settings || busy} onClick={() => void convertToCurves()} data-testid="pb-convert">
        <Icon name="curves" size={16} />{t('tt.convert')}
      </button>
    </>
  );
}

const ZOOM_CMDS = ['view.zoomIn', 'view.zoomOut', 'view.zoom100', 'view.fitPage', 'view.fitSelection'];

/**
 * The property bar under the toolbar. Like CorelDRAW's, it shows what the current tool or selection needs:
 * position, size and shaping for a selection; the page and grid with nothing selected; type settings for text;
 * the options of a drawing tool; zoom steps for Zoom and Pan.
 */
export function ToolOptions() {
  const { t } = useT();
  const tool = useStore(designStore, s => s.tool);
  const raw = useStore(designStore, s => s.selected);
  const doc = useStore(projectStore, s => docOf(s.project));
  const values = useStore(designStore, s => `${s.sides},${s.points},${s.inner},${s.turns},${s.cols},${s.rows}`);
  useCommandStates(ZOOM_CMDS);
  const def = TOOL_DEFS.find(x => x.id === tool);
  void values;
  const s = designStore.get();
  const ids = editable(doc, raw);
  const num = (v: string, lo: number, hi: number) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : null; };
  const picking = tool === 'pick' || tool === 'move';
  // As in CorelDRAW, a drawing tool keeps its own options and, once something is drawn, the object's size and shaping too.
  return (
    <div className="tool-options" data-testid="tool-options" data-scroll-strip>
      {def && <strong className="tool-name"><Icon name={def.icon} size={16} />{t(def.label)}</strong>}
      {tool === 'text' ? <TextBar />
        : picking ? (ids.length ? <SelectionBar ids={ids} /> : <PageBar />)
          : tool === 'zoom' || tool === 'pan' ? ZOOM_CMDS.map(id => <BarCmd key={id} id={id} />)
            : (
              <>
                {(OPTIONS[tool] ?? []).map(o => (
                  <label key={o.key} className="opt">
                    <span>{t(o.label)}</span>
                    <input type="number" min={o.min} max={o.max} step={o.step} value={o.pct ? Math.round(s[o.key] * 100) : s[o.key]} data-testid={`opt-${o.key}`}
                      onChange={e => { const n = num(e.target.value, o.min, o.max); if (n !== null) designStore.patch({ [o.key]: o.pct ? n / 100 : Math.round(n) }); }} />
                  </label>
                ))}
                {ids.length ? <><span className="tb-sep" aria-hidden="true" /><SelectionBar ids={ids} /></> : HINTS[tool] && <span className="tool-hint">{t(HINTS[tool]!)}</span>}
              </>
            )}
    </div>
  );
}
