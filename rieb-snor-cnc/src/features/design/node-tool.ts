import { findTop, placed, updateItems } from '../../engines/vector-engine/document';
import { addNodes, allNodes, deleteNodes, moveNodes, segmentKinds, setSegments, splitAt, type NodePart, type NodeRef } from '../../engines/vector-engine/nodes';
import { IDENTITY, type PathItem, type Subpath } from '../../engines/vector-engine/types';
import { currentDoc, deleteSelection, editDoc } from './actions';
import { designStore } from './design-store';

/**
 * The Shape tool (CorelDRAW's F10): it edits the nodes of one curve. Every change is one undo step. The first change
 * puts the curve's placement into its nodes, so the nodes are in page millimetres from then on, and a shape or text
 * curve becomes a plain curve: a rectangle with a moved corner is no longer a rectangle, and text curves whose outline
 * was changed can no longer be opened as text without losing the change.
 */

/** The one curve the Shape tool works on: the only selected object, when it is a path that may be changed. */
export function nodeItem(): PathItem | null {
  const s = designStore.get();
  if (s.selected.length !== 1) return null;
  const doc = currentDoc(), found = findTop(doc, s.selected[0]);
  if (!found || found.item.type !== 'path' || found.item.locked || found.item.hidden || found.layer.locked) return null;
  return found.item;
}

export const pickedNodes = (): NodeRef[] => {
  const s = designStore.get();
  return s.nodes && s.selected[0] === s.nodes.item ? s.nodes.picked : [];
};

export function pickNodes(picked: NodeRef[]): void {
  const item = nodeItem();
  designStore.patch({ nodes: item ? { item: item.id, picked } : null });
}

/** The curve's nodes on the page. */
export const pageNodes = (item: PathItem): Subpath[] => placed(item);

/** Replaces the curve's nodes in one undo step and chooses `picked` afterwards. No nodes left removes the curve. */
function change(fn: (subpaths: Subpath[], picked: NodeRef[]) => { subpaths: Subpath[]; picked: NodeRef[] }): void {
  const item = nodeItem();
  if (!item) return;
  const { subpaths, picked } = fn(pageNodes(item), pickedNodes());
  if (!subpaths.length) { deleteSelection(); return; }
  editDoc(d => updateItems(d, [item.id], it => {
    if (it.type !== 'path') return it;
    const { text: _text, ...plain } = it;
    void _text;
    return { ...plain, kind: 'curves', subpaths, matrix: IDENTITY };
  }));
  designStore.patch({ nodes: { item: item.id, picked } });
}

export const canEditNodes = (): boolean => !!nodeItem();
export const hasPickedNodes = (): boolean => !!nodeItem() && pickedNodes().length > 0;
export function pickedKinds(): { curves: boolean; lines: boolean } {
  const item = nodeItem();
  return item ? segmentKinds(pageNodes(item), pickedNodes()) : { curves: false, lines: false };
}

export function addNodesAfterPicked(): void {
  change((subpaths, picked) => { const r = addNodes(subpaths, picked); return { subpaths: r.subpaths, picked: r.added.length ? r.added : picked }; });
}
export function deletePickedNodes(): void {
  change((subpaths, picked) => ({ subpaths: deleteNodes(subpaths, picked), picked: [] }));
}
export function setPickedSegments(kind: 'line' | 'curve'): void {
  change((subpaths, picked) => ({ subpaths: setSegments(subpaths, picked, kind), picked }));
}
export function movePickedNodes(dx: number, dy: number, part: NodePart = 'p', refs?: NodeRef[]): void {
  change((subpaths, picked) => ({ subpaths: moveNodes(subpaths, refs ?? picked, dx, dy, part), picked: refs ?? picked }));
}
export function addNodeAt(ref: NodeRef, t: number): void {
  change(subpaths => { const r = splitAt(subpaths, ref, t); return { subpaths: r.subpaths, picked: r.added ? [r.added] : [] }; });
}
export function pickAllNodes(): void {
  const item = nodeItem();
  if (item) pickNodes(allNodes(pageNodes(item)));
}
