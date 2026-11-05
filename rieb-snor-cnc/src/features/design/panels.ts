import { go, showPanel, uiStore } from '../../stores/ui-store';
import { revealDesignSection } from './DesignProperties';
import { designStore, type DesignPanel } from './design-store';
import { openFontStudio } from '../text/FontPicker';
import { startTextTool } from './text-tool';

/** Where each panel a menu or button asks for lives in the Design view's Properties. */
const SECTION: Partial<Record<DesignPanel, string>> = {
  size: 'size', transform: 'transform', align: 'align', curves: 'curves', svg: 'layers', object: 'object', view: 'grid', draw: 'document'
};

/**
 * Brings forward what a menu or button asks for. Arrange letters and Check before cutting open as task sections at the
 * top of Properties; text panels start the Text tool; nesting is the Nest & Cut view; the rest open their section.
 * The document is never changed.
 */
export function openPanel(panel: DesignPanel, jump?: NonNullable<ReturnType<typeof designStore.get>['jump']>['section']): void {
  if (panel === 'nesting') { go('nest'); showPanel(true); return; }
  if (panel === 'text' || panel === 'convert') { startTextTool('text'); return; }
  if (panel === 'fonts') { openFontStudio(); return; }
  if (uiStore.get().section !== 'design') go('design');
  if (panel === 'arrange' || panel === 'check') {
    const s = designStore.get();
    designStore.patch({ panel, tool: s.tool === 'text' || s.tool === 'node' ? 'pick' : s.tool, menu: null });
    showPanel(true);
    return;
  }
  const section = jump === 'page' ? 'document' : jump ?? SECTION[panel] ?? 'document';
  // Properties shows the page and the grid with nothing selected, and everything else outside the Text tool, so make
  // the section that was asked for one that is on screen.
  const s = designStore.get();
  const tool = s.tool === 'text' ? 'pick' : s.tool;
  designStore.patch(PAGE_SECTIONS.has(section) ? { menu: null, tool, selected: [] } : { menu: null, tool });
  revealDesignSection(section);
  showPanel(true);
}

const PAGE_SECTIONS = new Set(['document', 'grid']);
