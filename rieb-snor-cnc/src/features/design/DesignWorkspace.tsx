import { useEffect } from 'react';
import { useT } from '../../app/i18n';
import { Icon } from '../../components/icons';
import { uiStore } from '../../stores/ui-store';
import { useStore } from '../../stores/store';
import { nudge } from './actions';
import { COMMANDS, isEnabled, keyName } from './commands';
import { DesignCanvas } from './DesignCanvas';
import { designStore } from './design-store';
import { deletePickedNodes, hasPickedNodes, movePickedNodes, nodeItem, pickAllNodes, pickNodes } from './node-tool';
import { setTool, TOOL_DEFS } from './Toolbars';

/** Keys that mean the same as a listed shortcut. */
const ALIASES: Record<string, string> = { 'Ctrl+Shift+Z': 'Ctrl+Y', Backspace: 'Delete', 'Ctrl++': '+', 'Ctrl+-': '-' };
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** The Shape tool's own keys: Delete, the arrows and Ctrl+A act on nodes, Esc drops the chosen nodes. True when handled. */
function onNodeKey(k: string, e: KeyboardEvent): boolean {
  if (designStore.get().tool !== 'node' || !nodeItem()) return false;
  if (k === 'Ctrl+A') { pickAllNodes(); return true; }
  if (!hasPickedNodes()) return false;
  if (k === 'Delete') { deletePickedNodes(); return true; }
  if (k === 'Esc') { pickNodes([]); return true; }
  const arrow = ARROWS[e.key];
  if (arrow && !e.ctrlKey && !e.metaKey && !e.altKey) {
    // The same steps as moving objects: 1 mm, or 10 mm with Shift.
    const step = e.shiftKey ? 10 : 1;
    movePickedNodes(arrow[0] * step, arrow[1] * step);
    return true;
  }
  return false;
}

/** Shortcuts for the Design view. Typing in a field, an open window or an open menu keeps its own keys. */
export function onDesignKey(e: KeyboardEvent): void {
  if (uiStore.get().section !== 'design' || e.defaultPrevented || e.isComposing) return;
  const target = e.target as HTMLElement;
  if (/^(INPUT|SELECT|TEXTAREA)$/.test(target.tagName) || target.isContentEditable) return;
  if (uiStore.get().dialog || document.querySelector('dialog[open]') || target.closest('[role="menu"]')) return;
  let k = keyName(e);
  k = ALIASES[k] ?? k;
  // The app saves on Ctrl+S everywhere.
  if (k === 'Ctrl+S') return;
  if (onNodeKey(k, e)) { e.preventDefault(); return; }
  const s = designStore.get();
  if (k === 'Esc') {
    if (s.menu) designStore.patch({ menu: null });
    else if (s.focus) designStore.patch({ focus: false });
    else if (s.tool !== 'pick') setTool('pick');
    else designStore.patch({ selected: [] });
    return;
  }
  const arrow = ARROWS[e.key];
  if (arrow && !e.ctrlKey && !e.metaKey && !e.altKey) {
    if (!s.selected.length) return;
    e.preventDefault();
    const step = e.shiftKey ? 10 : 1;
    nudge(arrow[0] * step, arrow[1] * step);
    return;
  }
  const c = COMMANDS.find(x => x.keys === k && (s.mode === 'advanced' || !x.advanced));
  if (c) {
    e.preventDefault();
    if (isEnabled(c)) c.run();
    return;
  }
  const tool = TOOL_DEFS.find(x => x.keys === k && (s.mode === 'advanced' || !x.advanced));
  if (tool) { e.preventDefault(); setTool(tool.id); }
}

/** The Design view's canvas: the page with rulers. The toolbox, property bar and Properties are the shell's. */
export function DesignWorkspace() {
  const { t } = useT();
  const focus = useStore(designStore, s => s.focus);
  useEffect(() => {
    window.addEventListener('keydown', onDesignKey);
    return () => window.removeEventListener('keydown', onDesignKey);
  }, []);
  return (
    <div className={'design-ws' + (focus ? ' focus' : '')} data-testid="design-workspace">
      <h1 className="sr">{t('shell.view.design')}</h1>
      <DesignCanvas />
      {focus && (
        <button type="button" className="btn focus-exit" onClick={() => designStore.patch({ focus: false })} data-testid="design-focus-exit">
          <Icon name="shrink" size={16} />{t('design.focus.exit')}
        </button>
      )}
    </div>
  );
}
