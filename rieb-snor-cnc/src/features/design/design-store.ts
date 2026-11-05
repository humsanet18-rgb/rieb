import type { VItem } from '../../engines/vector-engine/types';
import { Store } from '../../stores/store';

export type DesignTool = 'pick' | 'move' | 'node' | 'text' | 'pan' | 'zoom' | 'measure' | 'rect' | 'ellipse' | 'polygon' | 'star' | 'spiral' | 'grid' | 'line' | 'polyline' | 'freehand';

/**
 * What a menu or button can ask the Properties panel for (see `openPanel`). Only 'arrange' and 'check' are stored, as the
 * task section shown at the top of Properties; the others open a section, a tool or the Nest & Cut view.
 */
export type DesignPanel = 'object' | 'view' | 'draw' | 'text' | 'fonts' | 'size' | 'transform' | 'align' | 'convert' | 'curves' | 'svg'
  | 'nesting' | 'arrange' | 'check';
export const DRAW_TOOLS: DesignTool[] = ['rect', 'ellipse', 'polygon', 'star', 'spiral', 'grid', 'line', 'polyline', 'freehand'];

export interface DesignState {
  tool: DesignTool;
  selected: string[];
  /** Screen pixels per millimetre. */
  zoom: number;
  /** Page coordinate shown at the canvas's top-left corner. */
  pan: { x: number; y: number };
  /** Set when the canvas should fit the page on its next layout. */
  fit: 'page' | 'selection' | null;
  cursor: [number, number] | null;
  /** Beginner hides the less common tools and commands. */
  mode: 'beginner' | 'advanced';
  grid: boolean;
  rulers: boolean;
  snap: boolean;
  gridMm: number;
  /** Duplicate and paste offset in mm. */
  nudge: number;
  sides: number;
  points: number;
  inner: number;
  turns: number;
  cols: number;
  rows: number;
  /** Command ids shown on the command strip over the page, in order. */
  toolbar: string[];
  /** The Standard toolbar (the operator's own commands) is shown under the property bar. Off by default. */
  strip: boolean;
  /** Canvas only: the toolbox, property bar and Properties step aside. */
  focus: boolean;
  /** The task section at the top of Properties: Arrange letters or Check before cutting. */
  panel: DesignPanel | null;
  /** Kept for callers that name a section to open; see `openPanel`. */
  jump: { section: 'align' | 'curves' | 'layers' | 'page'; n: number } | null;
  /** Nodes chosen with the Shape tool, as [subpath, node] of the one curve being edited. */
  nodes: { item: string; picked: [number, number][] } | null;
  menu: string | null;
  /** Copied objects; kept in memory only. */
  clipboard: VItem[];
  pasteCount: number;
}

/** The Standard toolbar's commands, when the operator turns it on (Window → Standard toolbar) and has not customised it. */
export const DEFAULT_TOOLBAR = [
  'file.importSvg', 'text.convert', '|', 'vector.join', 'vector.separate', 'vector.clean', '|', 'object.rotateCcw', 'object.rotateCw',
  'object.flipH', 'object.flipV', '|', 'layout.arrange', 'arrange.alignCenter', 'arrange.distributeH', '|',
  'view.zoomOut', 'view.zoomIn', 'view.fitPage', 'view.focus', '|', 'cnc.check', 'cnc.send', 'cnc.export'
];
/** Earlier defaults; a toolbar still equal to one of them is upgraded, a customized one is kept. */
const OLD_TOOLBARS = [
  ['file.new', 'file.open', 'file.save', '|', 'edit.undo', 'edit.redo', '|', 'file.importSvg', 'file.exportSvg', '|',
    'object.group', 'object.ungroup', 'path.combine', 'path.breakApart', '|', 'arrange.alignLeft', 'arrange.alignCenter', 'arrange.alignRight',
    'arrange.distributeH', '|', 'view.fitPage', 'view.focus', 'view.snap', 'window.layers', '|', 'cnc.send', 'cnc.nesting', 'cnc.toolpath', 'cnc.export'],
  ['file.new', 'file.open', 'file.save', '|', 'edit.undo', 'edit.redo', '|', 'file.importSvg', 'tool.text', 'text.convert', '|',
    'vector.join', 'vector.separate', 'vector.clean', '|', 'layout.arrange', 'arrange.alignCenter', 'arrange.distributeH', '|',
    'view.fitPage', 'view.focus', '|', 'cnc.send', 'file.exportSvg', 'cnc.export', '|', 'file.preferences', 'help.guide']
].map(x => x.join());

const KEY = 'rieb-snor.design';
type Saved = Pick<DesignState, 'mode' | 'grid' | 'rulers' | 'snap' | 'gridMm' | 'nudge' | 'toolbar'> & { standard?: boolean };
function read(): Partial<Saved> {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; }
}
const saved = read();
const n = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && v >= lo && v <= hi ? v : d);

export const designStore = new Store<DesignState>({
  tool: 'pick', selected: [], zoom: 1, pan: { x: -20, y: -20 }, fit: 'page', cursor: null,
  mode: saved.mode === 'advanced' ? 'advanced' : 'beginner',
  grid: saved.grid !== false, rulers: saved.rulers !== false, snap: saved.snap === true,
  gridMm: n(saved.gridMm, 1, 100, 10), nudge: n(saved.nudge, 0, 1000, 10),
  sides: 6, points: 5, inner: 0.45, turns: 3, cols: 4, rows: 3,
  toolbar: Array.isArray(saved.toolbar) && !OLD_TOOLBARS.includes(saved.toolbar.join())
    ? saved.toolbar.filter((x): x is string => typeof x === 'string').slice(0, 60) : DEFAULT_TOOLBAR,
  strip: saved.standard === true, focus: false, panel: null, jump: null, nodes: null, menu: null, clipboard: [], pasteCount: 0
});

export function saveDesignPrefs(): void {
  const { mode, grid, rulers, snap, gridMm, nudge, toolbar, strip } = designStore.get();
  try { localStorage.setItem(KEY, JSON.stringify({ mode, grid, rulers, snap, gridMm, nudge, toolbar, standard: strip })); } catch { /* preferences reset next time */ }
}

export const ZOOM = { min: 0.05, max: 64 };

// A task section (Arrange letters, Check before cutting) gives way when a drawing or text tool is picked. Node choices
// belong to one curve and clear when that curve is no longer the selection.
let last = designStore.get();
designStore.subscribe(() => {
  const s = designStore.get(), prev = last;
  last = s;
  if (s.panel && s.tool !== prev.tool && s.tool !== 'pick' && s.tool !== 'move' && s.tool !== 'pan' && s.tool !== 'zoom') designStore.patch({ panel: null });
  if (s.nodes && (s.selected.length !== 1 || s.selected[0] !== s.nodes.item || s.tool !== 'node')) designStore.patch({ nodes: null });
});
