import { activeLayout, projectStore } from '../../stores/project-store';
import { uiStore } from '../../stores/ui-store';

/** Selects every piece on the sheet shown. */
export function selectAllOnSheet(): void {
  const layout = activeLayout(projectStore.get().project), s = layout?.sheets[Math.min(uiStore.get().sheet, layout.sheets.length - 1)];
  if (s) uiStore.patch({ selected: s.pieces.map(p => p.key) });
}
