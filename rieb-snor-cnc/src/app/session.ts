import { arrangeStore } from '../features/design/ArrangePanel';
import { designStore } from '../features/design/design-store';
import { textTool } from '../features/design/text-tool';
import { quickStore } from '../features/quick/quick-store';
import { resetBatch } from '../features/text/batch-store';
import { resetTextForDocument } from '../features/text/text-store';
import { flushSave, onOtherTab, onProjectSwitch, projectStore } from '../stores/project-store';
import { toast, uiStore } from '../stores/ui-store';
import { cancelJob, cancelToolpaths } from './actions';
import { tr } from './i18n';

/**
 * Everything that belongs to one open document, outside the project itself, and how it resets when another document is
 * opened or created. This is the only place it is listed, so a new piece of document state is added here or nowhere.
 * Preferences (language, theme, unit, font, grid, panel sizes) and the clipboard are not document state and stay.
 */
export function resetDocumentState(): void {
  // Work started for the previous document stops; its results would otherwise land in this one.
  cancelJob();
  cancelToolpaths();
  const ui = uiStore.get();
  uiStore.patch({
    selected: [], sheet: 0, failures: [], highlightRow: null, flash: null, job: null,
    toolpaths: null, toolpathKey: null, toolpathBusy: false, confirmed: false,
    playback: { ...ui.playback, position: 0, playing: false },
    // A window open over the old document (an import report, a tool) belongs to it.
    dialog: ui.dialog === 'help' ? ui.dialog : null
  });
  designStore.patch({ selected: [], tool: 'pick', panel: null, jump: null, menu: null, fit: 'page', pasteCount: 0, cursor: null });
  textTool.patch({ editing: null, preview: null, at: [20, 20], status: 'idle', error: null, detail: '', busy: false, focus: null, rowPreviews: {} });
  resetTextForDocument();
  resetBatch();
  quickStore.patch({ step: 'text', item: null, busy: false });
  arrangeStore.patch({ ghost: null });
}

let installed = false;

/** Installs the document-switch reset, saving when the tab is hidden, and the warning about other tabs. Once, at start-up. */
export function installSession(): void {
  if (installed) return;
  installed = true;
  onProjectSwitch(resetDocumentState);
  // Phones close background tabs without warning, so work is written as soon as the tab is hidden.
  const save = () => { if (projectStore.get().saveState === 'saving') void flushSave(); };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') save(); });
  window.addEventListener('pagehide', save);
  let warned = '';
  onOtherTab(id => {
    if (warned === id) return;
    warned = id;
    toast(tr('safety.otherTab'), true);
  });
}
