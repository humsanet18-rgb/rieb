import { generate } from '../../app/actions';
import { findTop } from '../../engines/vector-engine/document';
import { activeLayout, isCurrent, projectStore, sessionToken } from '../../stores/project-store';
import { Store } from '../../stores/store';
import { currentDoc, sendToProduction } from '../design/actions';
import { designStore } from '../design/design-store';
import { convertToCurves, textTool } from '../design/text-tool';
import { layoutOutdated } from '../nesting/NestPanel';
import { textStore } from '../text/text-store';

/** The three steps of a quick job. */
export type QuickStep = 'text' | 'nest' | 'export';
export const QUICK_STEPS: QuickStep[] = ['text', 'nest', 'export'];

export interface QuickState {
  step: QuickStep;
  /** The text curves this screen made, so changing the text replaces them instead of adding more. */
  item: string | null;
  busy: boolean;
}

export const quickStore = new Store<QuickState>({ step: 'text', item: null, busy: false });

/** Whether the text was already turned into curves and sent to nesting, with nothing changed since. */
export function textIsSent(): boolean {
  const { item } = quickStore.get(), found = item ? findTop(currentDoc(), item)?.item : null;
  if (!found || found.type !== 'path' || !found.text) return false;
  const s = textStore.get(), src = found.text;
  return src.text === s.text && src.font === s.fontId && src.refGlyph === s.refGlyph.trim() && src.refHeight === s.refHeight
    && src.align === s.align && src.lineGap === s.lineGap && src.tracking === s.tracking;
}

/**
 * Step 1 → 2: the typed text becomes curves on the design page (replacing the ones this screen made before) and goes to
 * nesting as one design. Imported SVG designs are already there. Returns false when there is nothing to nest.
 */
export async function finishText(): Promise<boolean> {
  if (quickStore.get().busy) return false;
  const typed = textStore.get().text.trim().length > 0;
  if (typed && !textIsSent()) {
    quickStore.patch({ busy: true });
    const token = sessionToken();
    const { item } = quickStore.get();
    if (item && findTop(currentDoc(), item)) textTool.patch({ editing: item });
    else textTool.patch({ editing: null, at: [20, 20] });
    const ok = await convertToCurves();
    if (!isCurrent(token)) return false;
    const id = designStore.get().selected[0] ?? null;
    if (ok && id) {
      quickStore.patch({ item: id });
      designStore.patch({ selected: [id] });
      sendToProduction();
    }
    quickStore.patch({ busy: false });
    if (!ok) return false;
  }
  return projectStore.get().project.designs.length > 0;
}

/** Nests when there is no layout yet or the designs or sheet changed since the last one. */
export function nestIfNeeded(): void {
  const { project } = projectStore.get();
  if (!project.designs.length) return;
  const layout = activeLayout(project);
  if (!layout || layoutOutdated(project, layout)) void generate();
}

export async function goStep(step: QuickStep): Promise<void> {
  const from = quickStore.get().step;
  if (step !== 'text' && from === 'text' && !(await finishText())) return;
  quickStore.patch({ step });
  if (step !== 'text') nestIfNeeded();
}
