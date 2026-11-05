import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Icon, type IconName } from '../components/icons';
import { IconButton } from '../components/ui';
import { ResizeHandle } from '../features/geometry/PropertiesPanel';
import { useStore } from '../stores/store';
import { togglePanel, uiStore, type View } from '../stores/ui-store';
import { useT, type Key } from './i18n';
import type { FlowState } from './sections';

/**
 * Which sections are open, per context (nothing selected, a selection, the Text tool, Nest & Cut…). Each context opens
 * the most relevant section by default (a selection opens two that are read together); what the operator opens or closes is remembered for the session.
 */
const opened = new Map<string, Set<string>>();
const listeners = new Set<() => void>();
const changed = () => listeners.forEach(l => l());

/** The sections a context opens by default: one, or a short list that is read together (an object's name and size). */
export type Preferred = string | readonly string[];

function openSet(context: string, preferred: Preferred): Set<string> {
  let set = opened.get(context);
  if (!set) { set = new Set(typeof preferred === 'string' ? [preferred] : preferred); opened.set(context, set); }
  return set;
}

/** Opens a section from outside (a menu, a property-bar button) and asks it to scroll into view. */
export function revealSection(context: string, id: string, preferred: Preferred = id): void {
  openSet(context, preferred).add(id);
  reveal = { id, n: reveal.n + 1 };
  changed();
}
let reveal = { id: '', n: 0 };

export interface SectionsApi { context: string; isOpen: (id: string) => boolean; toggle: (id: string) => void; reveal: { id: string; n: number } }

/** The open sections of one context of the panel. */
export function useSections(context: string, preferred: Preferred): SectionsApi {
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force(n => n + 1);
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, []);
  const set = openSet(context, preferred);
  return {
    context, reveal,
    isOpen: id => set.has(id),
    toggle: id => { if (set.has(id)) set.delete(id); else set.add(id); changed(); }
  };
}

const STATE_ICON: Record<FlowState, IconName> = { done: 'check', todo: 'info', stale: 'warn', errors: 'warn' };

/**
 * One foldable section of the Properties panel. The heading shows its job state as a coloured mark when it has one
 * (Nest & Cut), and optional actions such as a close button for task sections.
 */
export function InspectorSection({ api, id, title, icon, children, state, actions, testId, flush }: {
  api: SectionsApi; id: string; title: string; icon: IconName; children: ReactNode; state?: FlowState; actions?: ReactNode; testId?: string;
  /** No padding inside: for lists that run edge to edge. */
  flush?: boolean;
}) {
  const { t } = useT();
  const open = api.isOpen(id);
  const ref = useRef<HTMLElement>(null);
  const shown = useRef(api.reveal.n);
  useEffect(() => {
    if (api.reveal.id !== id || api.reveal.n === shown.current) return;
    shown.current = api.reveal.n;
    const el = ref.current;
    if (!el) return;
    el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    el.classList.remove('flash-section');
    void el.offsetWidth;
    el.classList.add('flash-section');
  }, [api.reveal, id]);
  return (
    <section ref={ref} className={'ins-section' + (open ? ' open' : '')} data-testid={testId ?? `ins-${id}`} data-section={id} data-state={state}>
      <h3 className="ins-head">
        <button type="button" aria-expanded={open} onClick={() => api.toggle(id)} data-testid={`ins-toggle-${id}`}>
          <Icon name="right" size={14} className="ins-chevron" />
          <Icon name={icon} size={16} />
          <span className="ins-title">{title}</span>
          {state && <span className={`ins-state ${state}`} title={t(`cut.state.${state}` as Key)}><Icon name={STATE_ICON[state]} size={12} /><span className="sr">{t(`cut.state.${state}` as Key)}</span></span>}
        </button>
        {actions && <span className="ins-actions">{actions}</span>}
      </h3>
      {open && <div className={'ins-body' + (flush ? ' flush' : '')}>{children}</div>}
    </section>
  );
}

/**
 * The Properties panel on the right of the workspace: a heading that says what the panel is showing, the sections,
 * and an optional footer with the next step. It can be resized from its left edge and folded away; on tablets and phones
 * it is shown over the canvas only when asked for.
 */
export function Inspector({ view, title, subtitle, footer, children }: { view: View; title: string; subtitle?: string; footer?: ReactNode; children: ReactNode }) {
  const { t } = useT();
  const open = useStore(uiStore, s => s.inspector);
  const drawer = useStore(uiStore, s => s.drawer === 'props');
  const width = useStore(uiStore, s => s.propsWidth);
  return (
    <aside className="inspector" data-open={open} data-drawer={drawer} data-view={view} style={{ '--ins-w': `${width}px` } as CSSProperties}
      aria-label={t('shell.props')} data-testid="inspector">
      <ResizeHandle side="left" />
      <header className="ins-top">
        <div className="ins-heading">
          <h2 data-testid="inspector-title">{title}</h2>
          {subtitle && <p data-testid="inspector-sub">{subtitle}</p>}
        </div>
        <IconButton icon="panelRight" label={`${t('shell.props.hide')} (Ctrl+B)`} onClick={togglePanel} testId="hide-panel" />
      </header>
      <div className="ins-scroll" data-testid="inspector-body">{children}</div>
      {footer && <footer className="ins-foot">{footer}</footer>}
    </aside>
  );
}
