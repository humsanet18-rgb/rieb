import { createProject, downloadProject, generate, saveAsPrompt, saveNow } from '../../app/actions';
import { openArrange } from './ArrangePanel';
import { openCheck } from './CheckPanel';
import type { Key } from '../../app/i18n';
import type { IconName } from '../../components/icons';
import { activeLayout, projectStore, redo, undo } from '../../stores/project-store';
import { focusCut, go, goView, openModal, savePrefs, togglePanel, uiStore } from '../../stores/ui-store';
import {
  alignSelection, breakApartSelection, cleanSelection, combineSelection, copySelection, cutSelection, deleteSelection, distributeSelection,
  duplicateSelection, exportSvg, fitPage, fitSelection, flipSelection, groupSelection, hasHidden, hasLocked, hasSelection, hideSelection,
  joinSelection, lockSelection, newLayer, orderSelection, pageFromSheet, paste, reverseSelection, rotateSelection, selectAll, selectCurves, selection,
  sendToProduction, separateSelection, showAll, ungroupSelection, unlockAll, zoomBy, currentDoc
} from './actions';
import { setSettings } from '../nesting/SheetPanel';
import { rowsReady } from '../text/batch-store';
import { textProblems, textStore } from '../text/text-store';
import { convertTextTool, editTextItem, startTextTool, textTool, usingRows } from './text-tool';
import { designStore, saveDesignPrefs, type DesignState } from './design-store';
import { addNodesAfterPicked, deletePickedNodes, hasPickedNodes, pickedKinds, setPickedSegments } from './node-tool';
import { openPanel } from './panels';
import { findTop } from '../../engines/vector-engine/document';

export interface Command {
  id: string;
  label: Key;
  icon?: IconName;
  /** Shown in menus and the palette, and matched by the keyboard handler. */
  keys?: string;
  run: () => void;
  enabled?: () => boolean;
  /** For toggles: whether it is on. */
  checked?: () => boolean;
  /** Hidden in beginner mode. */
  advanced?: boolean;
  /** Its shortcut works in both views and on the Start screen, not only on the Design page. */
  anywhere?: boolean;
}

const sel = (n = 1) => () => hasSelection(n);
const toggle = (key: 'grid' | 'rulers' | 'snap' | 'strip') => () => { designStore.patch({ [key]: !designStore.get()[key] } as Partial<DesignState>); saveDesignPrefs(); };
const on = (key: 'grid' | 'rulers' | 'snap' | 'strip') => () => designStore.get()[key];
const hasGroup = () => { const doc = currentDoc(); return selection().some(id => findTop(doc, id)?.item.type === 'group'); };
const hasPaths = () => { const doc = currentDoc(); return selection().some(id => findTop(doc, id)?.item.type === 'path'); };
const multiPath = () => { const doc = currentDoc(); return selection().some(id => { const i = findTop(doc, id)?.item; return i?.type === 'path' && i.subpaths.length > 1; }); };
/** The one selected text curves, which Edit text opens in the Text tool again. */
const textItem = () => { const ids = selection(), doc = currentDoc(); const i = ids.length === 1 ? findTop(doc, ids[0])?.item : null; return i?.type === 'path' && i.text ? i : null; };
const dialog = (design: 'palette' | 'shortcuts' | 'customize') => () => uiStore.patch({ dialog: { design } });
const hasLayout = () => !!activeLayout(projectStore.get().project);
const hasDesigns = () => projectStore.get().project.designs.length > 0;
const textReady = () => {
  if (usingRows(textTool.get())) return rowsReady();
  const p = textProblems(textStore.get());
  return !p.text && !p.settings;
};
const hasCurves = () => { const doc = currentDoc(); return doc.layers.some(l => l.items.length > 0); };
const view = () => (uiStore.get().section === 'design' ? 'design' : ['import', 'nest', 'machine', 'path', 'editor'].includes(uiStore.get().section) ? 'cut' : null);

export const COMMANDS: Command[] = [
  { id: 'file.new', label: 'cmd.new', icon: 'new', keys: 'Ctrl+Alt+N', run: () => void createProject(), anywhere: true },
  { id: 'file.open', label: 'cmd.open', icon: 'open', keys: 'Ctrl+O', run: () => go('projects'), anywhere: true },
  { id: 'file.save', label: 'nav.save', icon: 'save', keys: 'Ctrl+S', run: () => void saveNow(), anywhere: true },
  { id: 'file.saveAs', label: 'cmd.saveAs', icon: 'save', keys: 'Ctrl+Shift+S', run: () => void saveAsPrompt(), anywhere: true },
  { id: 'file.backup', label: 'cmd.backup', icon: 'download', run: downloadProject },
  { id: 'file.importSvg', label: 'design.cmd.importSvg', icon: 'upload', keys: 'Ctrl+I', run: () => document.querySelector<HTMLInputElement>('[data-testid="design-file-input"]')?.click() },
  { id: 'file.importPieces', label: 'cmd.importPieces', icon: 'upload', run: () => { goView('cut'); openModal('import'); } },
  { id: 'file.exportSvg', label: 'design.cmd.exportSvg', icon: 'code', keys: 'Ctrl+E', run: exportSvg },
  { id: 'file.start', label: 'cmd.start', icon: 'home', run: () => go('home'), anywhere: true },
  // Options, as in CorelDRAW (Tools → Options) and Photoshop (Edit → Preferences): one window for every preference.
  { id: 'file.preferences', label: 'cmd.options', icon: 'gear', keys: 'Ctrl+Alt+O', run: () => uiStore.patch({ dialog: { design: 'options' } }), anywhere: true },

  { id: 'edit.undo', label: 'nav.undo', icon: 'undo', keys: 'Ctrl+Z', run: undo, enabled: () => projectStore.get().past.length > 0, anywhere: true },
  { id: 'edit.redo', label: 'nav.redo', icon: 'redo', keys: 'Ctrl+Y', run: redo, enabled: () => projectStore.get().future.length > 0, anywhere: true },
  { id: 'edit.cut', label: 'design.cmd.cut', icon: 'scissors', keys: 'Ctrl+X', run: cutSelection, enabled: sel() },
  { id: 'edit.copy', label: 'design.cmd.copy', icon: 'copy', keys: 'Ctrl+C', run: copySelection, enabled: sel() },
  { id: 'edit.paste', label: 'design.cmd.paste', icon: 'paste', keys: 'Ctrl+V', run: paste, enabled: () => designStore.get().clipboard.length > 0 },
  { id: 'edit.duplicate', label: 'design.cmd.duplicate', icon: 'copy', keys: 'Ctrl+D', run: duplicateSelection, enabled: sel() },
  { id: 'edit.delete', label: 'design.cmd.delete', icon: 'trash', keys: 'Delete', run: deleteSelection, enabled: sel() },
  { id: 'edit.selectAll', label: 'tool.selectAll', icon: 'selectAll', keys: 'Ctrl+A', run: selectAll },
  { id: 'edit.deselect', label: 'menu.deselect', icon: 'close', keys: 'Esc', run: () => designStore.patch({ selected: [] }), enabled: () => designStore.get().selected.length > 0 },

  { id: 'view.design', label: 'cmd.viewDesign', icon: 'pencil', keys: 'Alt+1', run: () => goView('design'), checked: () => view() === 'design', anywhere: true },
  { id: 'view.cut', label: 'cmd.viewCut', icon: 'nest', keys: 'Alt+2', run: () => goView('cut'), checked: () => view() === 'cut', anywhere: true },
  { id: 'view.zoomIn', label: 'canvas.zoomIn', icon: 'plus', keys: '+', run: () => zoomBy(1.25) },
  { id: 'view.zoomOut', label: 'canvas.zoomOut', icon: 'minus', keys: '-', run: () => zoomBy(0.8) },
  { id: 'view.zoom100', label: 'design.cmd.zoom100', icon: 'zoom', keys: 'Ctrl+1', run: () => designStore.patch({ fit: null, zoom: 96 / 25.4 }) },
  { id: 'view.fitPage', label: 'design.cmd.fitPage', icon: 'fit', keys: 'Shift+F4', run: fitPage },
  { id: 'view.fitSelection', label: 'design.cmd.fitSelection', icon: 'target', keys: 'Shift+F2', run: fitSelection, enabled: sel() },
  { id: 'view.focus', label: 'design.cmd.focus', icon: 'expand', keys: 'F9', run: () => designStore.patch({ focus: !designStore.get().focus, menu: null }), checked: () => designStore.get().focus },
  { id: 'view.grid', label: 'design.cmd.grid', icon: 'grid', run: toggle('grid'), checked: on('grid') },
  { id: 'view.rulers', label: 'design.cmd.rulers', icon: 'ruler', run: toggle('rulers'), checked: on('rulers') },
  { id: 'view.snap', label: 'design.cmd.snap', icon: 'magnet', run: toggle('snap'), checked: on('snap') },
  { id: 'view.theme', label: 'design.cmd.theme', icon: 'moon', run: () => { const s = uiStore.get(); uiStore.patch({ theme: s.theme === 'dark' ? 'light' : 'dark' }); savePrefs(); }, checked: () => uiStore.get().theme === 'dark' },

  { id: 'layout.pageFromSheet', label: 'design.cmd.pageFromSheet', icon: 'ruler', run: pageFromSheet },
  { id: 'layout.page', label: 'design.cmd.pageSetup', icon: 'file', run: () => openPanel('size', 'page') },
  { id: 'layout.newLayer', label: 'design.cmd.newLayer', icon: 'layers', run: newLayer },

  { id: 'object.group', label: 'design.cmd.group', icon: 'group', keys: 'Ctrl+G', run: groupSelection, enabled: sel(2) },
  { id: 'object.ungroup', label: 'design.cmd.ungroup', icon: 'ungroup', keys: 'Ctrl+U', run: ungroupSelection, enabled: hasGroup },
  { id: 'object.transform', label: 'design.cmd.transform', icon: 'sliders', keys: 'Alt+F7', run: () => openPanel('transform'), enabled: sel() },
  { id: 'object.rotateCw', label: 'design.cmd.rotateCw', icon: 'rotate', run: () => rotateSelection(90), enabled: sel() },
  { id: 'object.rotateCcw', label: 'design.cmd.rotateCcw', icon: 'rotate', run: () => rotateSelection(-90), enabled: sel() },
  { id: 'object.flipH', label: 'design.cmd.flipH', icon: 'flipH', run: () => flipSelection('h'), enabled: sel() },
  { id: 'object.flipV', label: 'design.cmd.flipV', icon: 'flipV', run: () => flipSelection('v'), enabled: sel() },
  { id: 'object.lock', label: 'design.cmd.lock', icon: 'lock', run: lockSelection, enabled: sel(), advanced: true },
  { id: 'object.unlockAll', label: 'design.cmd.unlockAll', icon: 'unlock', run: unlockAll, enabled: hasLocked, advanced: true },
  { id: 'object.hide', label: 'design.cmd.hide', icon: 'eyeOff', run: hideSelection, enabled: sel(), advanced: true },
  { id: 'object.showAll', label: 'design.cmd.showAll', icon: 'eye', run: showAll, enabled: hasHidden, advanced: true },

  // The Shape tool's node commands; they act on the nodes chosen on the one selected curve.
  { id: 'node.add', label: 'pb.node.add', icon: 'plus', run: addNodesAfterPicked, enabled: hasPickedNodes },
  { id: 'node.delete', label: 'pb.node.delete', icon: 'minus', run: deletePickedNodes, enabled: hasPickedNodes },
  { id: 'node.line', label: 'pb.node.line', icon: 'line', run: () => setPickedSegments('line'), enabled: () => hasPickedNodes() && pickedKinds().curves },
  { id: 'node.curve', label: 'pb.node.curve', icon: 'curves', run: () => setPickedSegments('curve'), enabled: () => hasPickedNodes() && pickedKinds().lines },

  // F8 belongs to the Text tool in the toolbox; this command puts it in the Text menu.
  { id: 'tool.text', label: 'tt.tool', icon: 'text', run: () => startTextTool('text') },
  { id: 'text.edit', label: 'cmd.editText', icon: 'edit', run: () => { const i = textItem(); if (i) editTextItem(i.id); }, enabled: () => !!textItem() },
  { id: 'text.convert', label: 'tt.convert', icon: 'curves', keys: 'Ctrl+Q', run: () => void convertTextTool(), enabled: textReady },
  { id: 'text.khmer', label: 'cmd.textWizard', icon: 'text', run: () => openModal('text') },

  { id: 'arrange.alignLeft', label: 'align.left', icon: 'alignLeft', keys: 'L', run: () => alignSelection('left'), enabled: sel() },
  { id: 'arrange.alignCenter', label: 'align.center', icon: 'alignCenter', keys: 'C', run: () => alignSelection('center'), enabled: sel() },
  { id: 'arrange.alignRight', label: 'align.right', icon: 'alignRight', keys: 'R', run: () => alignSelection('right'), enabled: sel() },
  { id: 'arrange.alignTop', label: 'align.top', icon: 'alignTop', keys: 'T', run: () => alignSelection('top'), enabled: sel() },
  { id: 'arrange.alignMiddle', label: 'align.middle', icon: 'alignMiddle', keys: 'E', run: () => alignSelection('middle'), enabled: sel() },
  { id: 'arrange.alignBottom', label: 'align.bottom', icon: 'alignBottom', keys: 'B', run: () => alignSelection('bottom'), enabled: sel() },
  { id: 'arrange.centerPage', label: 'design.cmd.centerPage', icon: 'target', keys: 'P', run: () => { alignSelection('center', true); alignSelection('middle', true); }, enabled: sel() },
  { id: 'arrange.distributeH', label: 'align.distH', icon: 'distributeH', run: () => distributeSelection('x'), enabled: sel(3) },
  { id: 'arrange.distributeV', label: 'align.distV', icon: 'distributeV', run: () => distributeSelection('y'), enabled: sel(3) },
  { id: 'arrange.front', label: 'design.cmd.front', icon: 'front', keys: 'Shift+PageUp', run: () => orderSelection('front'), enabled: sel() },
  { id: 'arrange.back', label: 'design.cmd.back', icon: 'back', keys: 'Shift+PageDown', run: () => orderSelection('back'), enabled: sel() },
  { id: 'arrange.forward', label: 'design.cmd.forward', icon: 'up', keys: 'Ctrl+PageUp', run: () => orderSelection('forward'), enabled: sel(), advanced: true },
  { id: 'arrange.backward', label: 'design.cmd.backward', icon: 'down', keys: 'Ctrl+PageDown', run: () => orderSelection('backward'), enabled: sel(), advanced: true },

  { id: 'vector.selectCurves', label: 'design.cmd.selectCurves', icon: 'selectAll', run: selectCurves, enabled: hasCurves },
  { id: 'vector.join', label: 'design.cmd.join', icon: 'weld', keys: 'Ctrl+J', run: joinSelection, enabled: sel() },
  { id: 'vector.separate', label: 'design.cmd.separate', icon: 'separate', keys: 'Ctrl+Shift+K', run: separateSelection, enabled: hasPaths },
  { id: 'vector.clean', label: 'design.cmd.clean', icon: 'clean', run: cleanSelection, enabled: sel() },

  { id: 'layout.arrange', label: 'design.cmd.arrange', icon: 'arrange', run: openArrange, enabled: hasCurves },
  { id: 'layout.align', label: 'design.cmd.alignPanel', icon: 'alignCenter', run: () => openPanel('align'), enabled: sel() },
  { id: 'layout.rows', label: 'design.cmd.rows', icon: 'rows', run: () => { setSettings(x => ({ ...x, mode: 'auto', arrange: 'rows', cut: { ...x.cut, order: 'rows' } })); openPanel('nesting'); } },

  { id: 'path.combine', label: 'design.cmd.combine', icon: 'combine', keys: 'Ctrl+L', run: combineSelection, enabled: sel(2) },
  { id: 'path.breakApart', label: 'design.cmd.breakApart', icon: 'breakApart', keys: 'Ctrl+K', run: breakApartSelection, enabled: multiPath },
  { id: 'path.reverse', label: 'design.cmd.reverse', icon: 'reverse', run: reverseSelection, enabled: hasPaths, advanced: true },

  { id: 'tools.palette', label: 'design.cmd.palette', icon: 'command', keys: 'Ctrl+Shift+P', run: dialog('palette'), anywhere: true },
  { id: 'tools.shortcuts', label: 'design.cmd.shortcuts', icon: 'keyboard', run: dialog('shortcuts') },
  { id: 'tools.customize', label: 'design.cmd.customize', icon: 'sliders', run: dialog('customize') },
  { id: 'tools.advanced', label: 'design.cmd.advanced', icon: 'gear', run: () => { designStore.patch({ mode: designStore.get().mode === 'advanced' ? 'beginner' : 'advanced' }); saveDesignPrefs(); }, checked: () => designStore.get().mode === 'advanced' },

  { id: 'cnc.check', label: 'chk.open.cmd', icon: 'check', run: openCheck, enabled: hasCurves },
  // The pieces go to Nest & Cut, and so does the person: nesting is the next step.
  { id: 'cnc.send', label: 'design.cmd.send', icon: 'send', keys: 'Ctrl+Enter', run: () => { if (sendToProduction()) { focusCut('nesting'); goView('cut'); } } },
  { id: 'cnc.nestNow', label: 'cmd.nestNow', icon: 'nest', run: () => { goView('cut'); void generate(); }, enabled: () => hasDesigns() && !uiStore.get().job },
  { id: 'cnc.nesting', label: 'cmd.nestOptions', icon: 'sliders', run: () => { goView('cut'); openModal('nest'); } },
  { id: 'cnc.toolpath', label: 'toolpath.open', icon: 'path', run: () => { go('path'); openModal('toolpath'); }, enabled: hasLayout },
  { id: 'cnc.machine', label: 'cut.machineMore', icon: 'machine', run: () => openModal('machine') },
  { id: 'cnc.gcode', label: 'tool.gcode', icon: 'code', run: () => openModal('gcode'), enabled: hasLayout },
  { id: 'cnc.simulation', label: 'nav.section.editor', icon: 'editor', run: () => go('editor') },
  { id: 'cnc.export', label: 'nav.section.export', icon: 'download', run: () => openModal('export') },

  { id: 'window.properties', label: 'cmd.props', icon: 'panelRight', keys: 'Ctrl+B', run: togglePanel, checked: () => uiStore.get().inspector, anywhere: true },
  { id: 'window.strip', label: 'cmd.standard', icon: 'sliders', run: toggle('strip'), checked: on('strip') },
  { id: 'window.bottom', label: 'cmd.simulation', icon: 'editor', run: () => { uiStore.patch({ bottom: !uiStore.get().bottom }); savePrefs(); }, checked: () => uiStore.get().bottom },
  { id: 'window.layers', label: 'design.cmd.layers', icon: 'layers', run: () => openPanel('svg', 'layers') },
  { id: 'window.fonts', label: 'fs.title', icon: 'font', run: () => uiStore.patch({ dialog: { design: 'fonts' } }) },
  { id: 'window.quick', label: 'nav.section.quick', icon: 'send', run: () => go('quick') },
  { id: 'window.shop', label: 'nav.section.shop', icon: 'shop', run: () => go('shop') },

  { id: 'help.guide', label: 'nav.help', icon: 'help', keys: 'F1', run: () => uiStore.patch({ dialog: 'help' }), anywhere: true },
  { id: 'help.about', label: 'cmd.about', icon: 'info', run: () => uiStore.patch({ dialog: { app: 'about' } }) },
  { id: 'help.audit', label: 'audit.cmd', icon: 'audit', run: () => uiStore.patch({ dialog: { app: 'audit' } }) },
  { id: 'file.trash', label: 'cmd.trash', icon: 'trash', run: () => uiStore.patch({ dialog: { app: 'trash' } }) }
];

export const command = (id: string): Command | undefined => COMMANDS.find(c => c.id === id);
export const isEnabled = (c: Command): boolean => !c.enabled || c.enabled();

export interface Menu { id: string; label: Key; items: string[] }

/** The menu bar, as in CorelDRAW and Illustrator. Each entry is a command id or '|' for a separator. */
export const MENUS: Menu[] = [
  { id: 'file', label: 'design.menu.file', items: ['file.new', 'file.open', 'file.trash', '|', 'file.save', 'file.saveAs', 'file.backup', '|', 'file.importSvg', 'file.importPieces', 'file.exportSvg', 'cnc.export', '|', 'file.start', 'window.quick', 'window.shop'] },
  { id: 'edit', label: 'design.menu.edit', items: ['edit.undo', 'edit.redo', '|', 'edit.cut', 'edit.copy', 'edit.paste', 'edit.duplicate', 'edit.delete', '|', 'edit.selectAll', 'edit.deselect', '|', 'tools.palette', 'file.preferences'] },
  { id: 'view', label: 'design.menu.view', items: ['view.design', 'view.cut', '|', 'view.zoomIn', 'view.zoomOut', 'view.zoom100', 'view.fitPage', 'view.fitSelection', 'view.focus', '|', 'view.grid', 'view.rulers', 'view.snap', '|', 'view.theme'] },
  { id: 'text', label: 'design.menu.text', items: ['tool.text', 'text.edit', 'text.convert', '|', 'text.khmer', 'window.fonts', '|', 'layout.arrange'] },
  { id: 'object', label: 'design.menu.object', items: ['object.group', 'object.ungroup', '|', 'object.transform', 'object.rotateCw', 'object.rotateCcw', 'object.flipH', 'object.flipV', '|', 'vector.selectCurves', 'vector.join', 'vector.separate', 'vector.clean', 'path.combine', 'path.breakApart', 'path.reverse', '|', 'node.add', 'node.delete', 'node.line', 'node.curve', '|', 'object.lock', 'object.unlockAll', 'object.hide', 'object.showAll'] },
  { id: 'arrange', label: 'design.menu.arrange', items: ['arrange.alignLeft', 'arrange.alignCenter', 'arrange.alignRight', 'arrange.alignTop', 'arrange.alignMiddle', 'arrange.alignBottom', 'arrange.centerPage', '|', 'layout.arrange', 'arrange.distributeH', 'arrange.distributeV', '|', 'arrange.front', 'arrange.back', 'arrange.forward', 'arrange.backward', '|', 'layout.page', 'layout.pageFromSheet', 'layout.newLayer', 'window.layers'] },
  { id: 'cnc', label: 'design.menu.cnc', items: ['cnc.check', 'cnc.send', '|', 'view.cut', 'cnc.nestNow', 'cnc.nesting', 'layout.rows', '|', 'cnc.machine', 'cnc.toolpath', 'cnc.gcode', 'cnc.simulation', 'cnc.export'] },
  { id: 'window', label: 'design.menu.window', items: ['window.properties', 'window.strip', 'window.bottom', '|', 'window.layers', 'window.fonts', '|', 'tools.customize', 'tools.advanced'] },
  { id: 'help', label: 'design.menu.help', items: ['help.guide', 'tools.shortcuts', '|', 'help.audit', 'help.about'] }
];

/** Commands that act on the Design page. Run from another screen, the Design view comes first so the result is in view. */
export const onDesignPage = (id: string): boolean =>
  !/^(file\.(new|open|save|saveAs|backup|preferences|start|importPieces|exportSvg)|edit\.(undo|redo)|view\.(design|cut|theme)|window\.|tools\.|help\.|cnc\.(nestNow|nesting|toolpath|machine|gcode|simulation|export)|layout\.rows)/.test(id);

/** Normalised key name of an event, in the same form as `Command.keys`. */
export function keyName(e: KeyboardEvent): string {
  const ctrl = e.ctrlKey || e.metaKey, printable = e.key.length === 1;
  const parts: string[] = [];
  if (ctrl) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  // Shift on its own is how '+' and capitals are typed; it only counts with Ctrl or on named keys.
  if (e.shiftKey && (!printable || ctrl)) parts.push('Shift');
  // With Alt, the key is read from the physical key so Alt+1 works on every keyboard layout, Khmer included.
  const digit = e.altKey && /^Digit\d$/.test(e.code) ? e.code.slice(5) : null;
  const k = digit ?? (e.key === ' ' ? 'Space' : e.key === 'Escape' ? 'Esc' : e.key === '=' ? '+' : printable ? e.key.toUpperCase() : e.key);
  return [...parts, k].join('+');
}
