import { Store } from '../../stores/store';

/**
 * What the sheet canvas shows, for the property bar and the status bar around it: the zoom, where the pointer is in mm,
 * and the size of the selected pieces. The canvas owns its view; the bars only read it and ask it to zoom or fit.
 */
export interface SheetViewState {
  /** Screen pixels per mm. */
  scale: number;
  cursor: [number, number] | null;
  /** Size of the selected pieces in mm. */
  selection: { w: number; h: number } | null;
  /** Pieces off the foam or in the edge margin on the sheet shown. */
  flagged: number;
}

export const sheetView = new Store<SheetViewState>({ scale: 1, cursor: null, selection: null, flagged: 0 });

interface Controller { fit: () => void; zoom: (factor: number) => void }
let controller: Controller | null = null;

/** The canvas registers how to fit and zoom while it is on screen. */
export function setSheetController(c: Controller | null): void { controller = c; }
export const fitSheet = (): void => controller?.fit();
export const zoomSheet = (factor: number): void => controller?.zoom(factor);
