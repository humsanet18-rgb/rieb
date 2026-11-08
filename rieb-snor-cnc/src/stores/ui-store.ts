import type { StrokeResult } from '../workers/jobs';
import type { ImportIssueCode } from '../engines/svg-parser/report';
import type { Point } from '../types/geometry';
import { Store } from './store';

export type Lang = 'km' | 'en';
export type Theme = 'light' | 'dark';
/** Workflows that open over the workspace. Only one is ever open; they never stack. */
export type ToolModal = 'import' | 'text' | 'nest' | 'toolpath' | 'machine' | 'gcode' | 'export';
/** The Design workspace's own windows. */
export type DesignDialog = 'palette' | 'shortcuts' | 'customize' | 'options' | 'fonts';
/** Windows of the app itself: Open (the documents on this device), Open on its Trash tab, About, and the system audit. */
export type AppDialog = 'open' | 'trash' | 'about' | 'audit';
export type Dialog = 'help' | { report: string } | { tool: ToolModal } | { design: DesignDialog } | { app: AppDialog } | null;

/**
 * Every screen in the app. 'design' and the five sheet sections are the one workspace: 'design' is its Design view, and
 * the sheet sections are its Nest & Cut view, each focusing one section of the Properties panel. The rest are pages.
 * 'projects' and 'settings' open as windows over the current screen (see `go`).
 */
export type Section = 'home' | 'quick' | 'design' | 'import' | 'nest' | 'machine' | 'path' | 'editor' | 'projects' | 'shop' | 'settings';
export const WORK_SECTIONS: Section[] = ['import', 'nest', 'machine', 'path', 'editor'];
/** Screens of the workspace: the Design view and the Nest & Cut view. */
export const DOCK_SECTIONS: Section[] = ['design', ...WORK_SECTIONS];

/** The workspace's two views of one document. */
export type View = 'design' | 'cut';
export const viewOf = (s: Section): View | null => (s === 'design' ? 'design' : WORK_SECTIONS.includes(s) ? 'cut' : null);

/** The sections of the Properties panel in the Nest & Cut view, in job order. */
export type CutSection = 'pieces' | 'nesting' | 'machine' | 'path' | 'simulate' | 'export';
export const CUT_SECTIONS: CutSection[] = ['pieces', 'nesting', 'machine', 'path', 'simulate', 'export'];
const CUT_OF: Partial<Record<Section, CutSection>> = { import: 'pieces', nest: 'nesting', machine: 'machine', path: 'path', editor: 'simulate' };

export type CanvasTool = 'pan' | 'select';

export interface Layers {
  designs: boolean; toolpath: boolean; direction: boolean; bridges: boolean; zones: boolean; start: boolean;
  grid: boolean; order: boolean; rows: boolean; issues: boolean; dims: boolean;
}

export interface JobState {
  kind: 'import' | 'nest' | 'strokes' | 'export';
  stage?: 'search' | 'fine';
  progress: number; sheets: number; pass: number; done?: number; total?: number; name?: string;
}

export interface ImportFailure { name: string; code: ImportIssueCode; detail?: string }

export type ShopTab = 'dashboard' | 'orders' | 'production' | 'customers' | 'stock' | 'money' | 'reports' | 'settings';

export interface UiState {
  lang: Lang;
  theme: Theme;
  section: Section;
  /** Kept so preferences saved by earlier versions read the same; not used. */
  panels: { left: boolean; right: boolean };
  /** The Properties panel is docked open on wide screens. */
  inspector: boolean;
  /** On tablets and phones the Properties panel is shown over the canvas only while this is set. */
  drawer: 'props' | null;
  /** The Nest & Cut view shows the cutting simulation row above the status bar once there is a path. */
  bottom: boolean;
  /** The Properties section the Nest & Cut view brings forward, and a counter so asking again scrolls to it again. */
  cutFocus: { section: CutSection; n: number };
  dialog: Dialog;
  selected: string[];
  sheet: number;
  layers: Layers;
  /** Row of the cutting sequence picked in the row list, drawn emphasised on the canvas. */
  highlightRow: number | null;
  job: JobState | null;
  toolpaths: StrokeResult | null;
  /** The layout object these toolpaths belong to; anything else means they are out of date. */
  toolpathKey: unknown;
  toolpathBusy: boolean;
  toast: { text: string; bad: boolean; id: number } | null;
  failures: ImportFailure[];
  confirmed: boolean;
  playback: { position: number; playing: boolean; speed: number };
  shopTab: ShopTab;
  /** The order open in its detail dialog. */
  shopOrder: string | null;
  /** Keeps the wire centred while the editor plays it back. */
  follow: boolean;
  flash: Point | null;
  /** The first-run guide on the home screen has been dismissed. */
  guided: boolean;
  tool: CanvasTool;
  /** The canvas layer menu is open. */
  layersOpen: boolean;
  /** Dragged pieces land on whole multiples of SNAP_MM. */
  snap: boolean;
  /** Width of the Properties panel in px. */
  propsWidth: number;
  /** The unit for lengths people type and read on the design page and in the Text tool. Values are always stored in mm. */
  unit: LengthUnit;
}

export const SNAP_MM = 5;
export const PROPS_WIDTH = { min: 260, max: 480, initial: 300 };

const PREFS = 'rieb-snor.prefs';
export type LengthUnit = 'mm' | 'cm';
type Prefs = Partial<Pick<UiState, 'lang' | 'theme' | 'layers' | 'panels' | 'guided' | 'snap' | 'propsWidth' | 'unit' | 'bottom' | 'inspector'>>;
function readPrefs(): Prefs {
  try { return JSON.parse(localStorage.getItem(PREFS) || '{}'); } catch { return {}; }
}
const prefs = readPrefs();

export const uiStore = new Store<UiState>({
  lang: prefs.lang === 'en' ? 'en' : 'km',
  // The workspace is dark like a photo editor's, unless the operator chose the light theme.
  theme: prefs.theme === 'light' ? 'light' : 'dark',
  section: 'home', panels: { left: true, right: true, ...prefs.panels }, inspector: prefs.inspector !== false, drawer: null, bottom: prefs.bottom !== false,
  cutFocus: { section: 'nesting', n: 0 },
  dialog: null, selected: [], sheet: 0, highlightRow: null,
  layers: { designs: true, toolpath: true, direction: true, bridges: true, zones: true, start: true, grid: true, order: false, rows: true, issues: true, dims: true, ...prefs.layers },
  job: null, toolpaths: null, toolpathKey: null, toolpathBusy: false, toast: null, failures: [], confirmed: false,
  playback: { position: 0, playing: false, speed: 10 }, shopTab: 'dashboard', shopOrder: null, follow: false, flash: null,
  guided: prefs.guided === true, tool: 'pan', layersOpen: false, snap: prefs.snap === true,
  propsWidth: typeof prefs.propsWidth === 'number' ? Math.min(PROPS_WIDTH.max, Math.max(PROPS_WIDTH.min, prefs.propsWidth)) : PROPS_WIDTH.initial,
  unit: prefs.unit === 'cm' ? 'cm' : 'mm'
});

export function savePrefs(): void {
  const { lang, theme, layers, panels, guided, snap, propsWidth, unit, bottom, inspector } = uiStore.get();
  try { localStorage.setItem(PREFS, JSON.stringify({ lang, theme, layers, panels, guided, snap, propsWidth, unit, bottom, inspector })); } catch { /* preferences just reset next time */ }
}

/**
 * Opens a screen. A sheet section opens the Nest & Cut view with that section of the Properties panel brought forward.
 * Projects and Settings are windows (Open, Options) over the current screen, so the work stays where it was.
 */
export function go(section: Section): void {
  const s = uiStore.get();
  if (section === 'projects') { uiStore.patch({ dialog: { app: 'open' } }); return; }
  if (section === 'settings') { uiStore.patch({ dialog: { design: 'options' } }); return; }
  const cut = CUT_OF[section];
  uiStore.patch({ section, highlightRow: null, ...(cut ? { cutFocus: { section: cut, n: s.cutFocus.n + 1 } } : {}) });
}

/** Switches the workspace's view; Nest & Cut opens on the section it showed last. */
export function goView(view: View): void {
  if (view === 'design') { go('design'); return; }
  const back = (Object.keys(CUT_OF) as Section[]).find(k => CUT_OF[k] === uiStore.get().cutFocus.section) ?? 'nest';
  go(back);
}

/** Brings one section of the Nest & Cut Properties forward without changing the screen's name. */
export function focusCut(section: CutSection): void {
  const s = uiStore.get();
  uiStore.patch({ cutFocus: { section, n: s.cutFocus.n + 1 } });
}

export const modalOf = (d: Dialog): ToolModal | null => (d && typeof d === 'object' && 'tool' in d ? d.tool : null);

/** Opens a workflow over the workspace. A modal that is already open closes itself first, so they never nest. */
export function openModal(tool: ToolModal): void {
  uiStore.patch({ dialog: { tool }, drawer: null });
}

export function closeModal(): void {
  uiStore.patch({ dialog: null });
}

/** Width below which the Properties panel is shown over the canvas instead of beside it; it matches the stylesheet. */
const NARROW = '(max-width: 1023px)';
export const isNarrow = (): boolean => typeof matchMedia === 'function' && matchMedia(NARROW).matches;

/** Shows or hides the Properties panel: docked on wide screens, over the canvas on tablets and phones. */
export function togglePanel(): void {
  const s = uiStore.get();
  if (isNarrow()) { uiStore.patch({ drawer: s.drawer === 'props' ? null : 'props' }); return; }
  uiStore.patch({ inspector: !s.inspector });
  savePrefs();
}

/** Brings the Properties panel into view. On tablets and phones it only opens when asked (`force`), so it never covers the work by surprise. */
export function showPanel(force = false): void {
  const s = uiStore.get();
  if (isNarrow()) { if (force && s.drawer !== 'props') uiStore.patch({ drawer: 'props' }); return; }
  if (!s.inspector) { uiStore.patch({ inspector: true }); savePrefs(); }
}

let toastTimer: ReturnType<typeof setTimeout> | undefined, toastId = 0;
export function toast(text: string, bad = false): void {
  clearTimeout(toastTimer);
  uiStore.patch({ toast: { text, bad, id: ++toastId } });
  toastTimer = setTimeout(() => uiStore.patch({ toast: null }), bad ? 6000 : 3500);
}
