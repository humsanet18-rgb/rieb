import type { VItem } from '../../engines/vector-engine/types';
import { Store } from '../../stores/store';

export type DesignTool = 'pick' | 'move' | 'text' | 'pan' | 'zoom' | 'measure' | 'rect' | 'ellipse' | 'polygon' | 'star' | 'spiral' | 'grid' | 'line' | 'polyline' | 'freehand';
export type PropsTab = 'object' | 'style' | 'layers' | 'page';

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
  /** Command ids shown on the main toolbar, in order. */
  toolbar: string[];
  toolbox: boolean;
  /** Properties panel open; closed leaves a narrow strip of tab icons. */
  props: boolean;
  /** Properties panel width in px. */
  propsW: number;
  /** Canvas only: the dock, toolbar and properties step aside. */
  focus: boolean;
  propsTab: PropsTab;
  /** What the properties panel shows when no tool or selection decides it: the Nesting settings, or the usual tabs. */
  panel: 'nesting' | 'arrange' | 'check' | null;
  /** A section of the Object panel to scroll to and highlight, e.g. from the toolbox's Align button. */
  jump: { section: 'align' | 'curves'; n: number } | null;
  menu: string | null;
  /** Copied objects; kept in memory only. */
  clipboard: VItem[];
  pasteCount: number;
}

/** The top toolbar of the tool-based workspace: file, history, the text-to-curves job, arranging, output, and help. */
export const DEFAULT_TOOLBAR = [
  'file.new', 'file.open', 'file.save', '|', 'edit.undo', 'edit.redo', '|', 'file.importSvg', 'tool.text', 'text.convert', '|',
  'vector.join', 'vector.separate', 'vector.clean', '|', 'layout.arrange', 'arrange.alignCenter', 'arrange.distributeH', '|',
  'view.fitPage', 'view.focus', '|', 'cnc.send', 'file.exportSvg', 'cnc.export', '|', 'file.preferences', 'help.guide'
];
/** The default before the tool-based workspace; a toolbar still equal to it is upgraded, a customized one is kept. */
const OLD_TOOLBAR = [
  'file.new', 'file.open', 'file.save', '|', 'edit.undo', 'edit.redo', '|', 'file.importSvg', 'file.exportSvg', '|',
  'object.group', 'object.ungroup', 'path.combine', 'path.breakApart', '|', 'arrange.alignLeft', 'arrange.alignCenter', 'arrange.alignRight',
  'arrange.distributeH', '|', 'view.fitPage', 'view.focus', 'view.snap', 'window.layers', '|', 'cnc.send', 'cnc.nesting', 'cnc.toolpath', 'cnc.export'
].join();

const KEY = 'rieb-snor.design';
type Saved = Pick<DesignState, 'mode' | 'grid' | 'rulers' | 'snap' | 'gridMm' | 'nudge' | 'toolbar' | 'toolbox' | 'props' | 'propsW'>;
function read(): Partial<Saved> {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; }
}
const saved = read();
export const PROPS_W = { min: 240, max: 480, initial: 280 };
/** Phones start with the properties closed, so the canvas gets the screen. */
const phone = typeof matchMedia === 'function' && matchMedia('(max-width: 899px)').matches;
const n = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && v >= lo && v <= hi ? v : d);

export const designStore = new Store<DesignState>({
  tool: 'pick', selected: [], zoom: 1, pan: { x: -20, y: -20 }, fit: 'page', cursor: null,
  mode: saved.mode === 'advanced' ? 'advanced' : 'beginner',
  grid: saved.grid !== false, rulers: saved.rulers !== false, snap: saved.snap === true,
  gridMm: n(saved.gridMm, 1, 100, 10), nudge: n(saved.nudge, 0, 1000, 10),
  sides: 6, points: 5, inner: 0.45, turns: 3, cols: 4, rows: 3,
  toolbar: Array.isArray(saved.toolbar) && saved.toolbar.join() !== OLD_TOOLBAR ? saved.toolbar.filter((x): x is string => typeof x === 'string').slice(0, 60) : DEFAULT_TOOLBAR,
  toolbox: saved.toolbox !== false, props: !phone && saved.props !== false, propsW: n(saved.propsW, PROPS_W.min, PROPS_W.max, PROPS_W.initial), focus: false, propsTab: 'object', panel: null, jump: null, menu: null, clipboard: [], pasteCount: 0
});

export function saveDesignPrefs(): void {
  const { mode, grid, rulers, snap, gridMm, nudge, toolbar, toolbox, props, propsW } = designStore.get();
  try { localStorage.setItem(KEY, JSON.stringify({ mode, grid, rulers, snap, gridMm, nudge, toolbar, toolbox, props, propsW })); } catch { /* preferences reset next time */ }
}

export const ZOOM = { min: 0.05, max: 64 };

// The Nesting panel gives way to what the operator does next: picking a drawing tool or selecting an object.
let last = designStore.get();
designStore.subscribe(() => {
  const s = designStore.get(), prev = last;
  last = s;
  if (!s.panel) return;
  // Arrange works on the selection, so choosing other objects keeps it open.
  if ((s.tool !== prev.tool && s.tool !== 'pick') || (s.panel === 'nesting' && s.selected !== prev.selected && s.selected.length)) designStore.patch({ panel: null });
});
