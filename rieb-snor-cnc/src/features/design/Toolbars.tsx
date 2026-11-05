import { useCallback, useEffect, useRef, useState } from 'react';
import { useT, type Key } from '../../app/i18n';
import { Icon, type IconName } from '../../components/icons';
import { Store, useStore } from '../../stores/store';
import { go, uiStore } from '../../stores/ui-store';
import { isEnabled } from './commands';
import { designStore, type DesignState, type DesignTool } from './design-store';
import { useCommandStates, visibleItems } from './MenuBar';
import { startTextTool } from './text-tool';

export interface ToolDef { id: DesignTool; icon: IconName; label: Key; keys: string; advanced?: boolean }

/** Canvas tools: each changes what a press on the canvas does. */
export const TOOL_GROUPS: { id: string; label: Key; tools: ToolDef[] }[] = [
  { id: 'select', label: 'design.tools.select', tools: [
    { id: 'pick', icon: 'pointer', label: 'design.tool.pick', keys: 'V' },
    { id: 'move', icon: 'move', label: 'design.tool.move', keys: 'M' },
    { id: 'node', icon: 'node', label: 'design.tool.node', keys: 'F10' },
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

/**
 * Picks a canvas tool. Properties then shows that tool's settings, or the selection's for the Pick tool. The document
 * is not touched.
 */
export function setTool(tool: DesignTool): void {
  if (tool === 'text') { startTextTool('text'); return; }
  if (uiStore.get().section !== 'design') go('design');
  designStore.patch({ tool, menu: null });
}

/** The Standard toolbar under the property bar (Window → Standard toolbar): the commands the operator chose, in their order. */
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
            data-tip={label} data-keys={c.keys} aria-label={label} onClick={c.run} data-testid={`tb-${c.id}`}>
            <Icon name={c.icon ?? 'more'} />
          </button>
        );
      })}
      <span className="tb-sep" aria-hidden="true" />
      <button type="button" className="tb-btn" data-tip={t('design.cmd.customize')} aria-label={t('design.cmd.customize')}
        onClick={() => uiStore.patch({ dialog: { design: 'customize' } })} data-testid="tb-customize">
        <Icon name="sliders" />
      </button>
    </div>
  );
}

/**
 * The toolbox on the left of the Design view: one slot per kind of tool, as in CorelDRAW and Illustrator. A slot with a
 * small corner triangle holds related tools; press and hold it, right-click it or click the triangle to choose another.
 * The slot then shows the tool last used from it.
 */
export const TOOL_SLOTS: { id: string; label: Key; tools: DesignTool[] }[] = [
  { id: 'pick', label: 'design.tools.select', tools: ['pick', 'move'] },
  { id: 'node', label: 'design.tool.node', tools: ['node'] },
  { id: 'freehand', label: 'design.tools.lines', tools: ['freehand', 'line', 'polyline'] },
  { id: 'rect', label: 'design.tool.rect', tools: ['rect'] },
  { id: 'ellipse', label: 'design.tool.ellipse', tools: ['ellipse'] },
  { id: 'polygon', label: 'design.tools.shapes', tools: ['polygon', 'star', 'spiral', 'grid'] },
  { id: 'text', label: 'tt.tool', tools: ['text'] },
  { id: 'zoom', label: 'design.tool.zoom', tools: ['zoom', 'pan'] },
  { id: 'measure', label: 'design.tool.measure', tools: ['measure'] }
];
/** Slots after which the toolbox draws a separator: selecting, drawing, text, viewing. */
export const SLOT_BREAKS = new Set(['node', 'polygon', 'text']);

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

/** One slot of the toolbox. It shows as pressed only while the Design view is open. */
export function Slot({ slot, testId }: { slot: (typeof TOOL_SLOTS)[number]; testId?: string }) {
  const { t } = useT();
  const current = useStore(designStore, s => s.tool);
  const onPage = useStore(uiStore, s => s.section === 'design');
  const advanced = useStore(designStore, s => s.mode === 'advanced');
  const remembered = useStore(slotStore, s => s[slot.id]);
  const [open, setOpen] = useState<{ x: number; y: number } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const hold = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const tools = slot.tools.filter(id => advanced || !TOOL_DEFS.find(d => d.id === id)!.advanced);
  const shown = tools.includes(current) ? current : remembered && tools.includes(remembered) ? remembered : tools[0];
  const def = TOOL_DEFS.find(d => d.id === shown)!, on = onPage && slot.tools.includes(current), more = tools.length > 1;
  const label = t(def.label);
  const show = () => {
    const r = btn.current!.getBoundingClientRect();
    // Beside the dock on wide screens; above the strip on phones, where the dock runs along the bottom.
    setOpen(r.left > 8 && r.bottom > innerHeight - 90 ? { x: Math.min(r.left, innerWidth - 230), y: r.top - 8 - tools.length * 40 } : { x: r.right + 6, y: r.top });
  };
  const close = useCallback(() => { setOpen(null); btn.current?.focus(); }, []);
  return (
    <div className="tool-slot" data-testid={testId}>
      <button ref={btn} type="button" className={'tool-btn' + (on ? ' on' : '')} aria-pressed={on} data-tip={label} data-keys={def.keys}
        data-tip-more={more ? t('tb.flyoutHint') : undefined}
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

export type ShapeOption = { key: keyof Pick<DesignState, 'sides' | 'points' | 'inner' | 'turns' | 'cols' | 'rows'>; label: Key; min: number; max: number; step: number; pct?: boolean };
/** The settings of the drawing tools that have any, shown in the dock while the tool is on. */
export const SHAPE_OPTIONS: Partial<Record<DesignTool, ShapeOption[]>> = {
  polygon: [{ key: 'sides', label: 'design.opt.sides', min: 3, max: 64, step: 1 }],
  star: [{ key: 'points', label: 'design.opt.points', min: 3, max: 64, step: 1 }, { key: 'inner', label: 'design.opt.inner', min: 5, max: 95, step: 5, pct: true }],
  spiral: [{ key: 'turns', label: 'design.opt.turns', min: 1, max: 30, step: 1 }],
  grid: [{ key: 'cols', label: 'design.opt.cols', min: 1, max: 50, step: 1 }, { key: 'rows', label: 'design.opt.rows', min: 1, max: 50, step: 1 }]
};
/** How to use each canvas tool, in one sentence. */
export const TOOL_HINTS: Partial<Record<DesignTool, Key>> = {
  pick: 'design.hint.pick', move: 'design.hint.move', node: 'design.hint.node', text: 'tt.hint', pan: 'design.hint.pan', zoom: 'design.hint.zoom', measure: 'design.hint.measure', rect: 'design.hint.shape', ellipse: 'design.hint.shape', polygon: 'design.hint.shape',
  star: 'design.hint.shape', spiral: 'design.hint.shape', grid: 'design.hint.shape', line: 'design.hint.line', polyline: 'design.hint.polyline', freehand: 'design.hint.freehand'
};
