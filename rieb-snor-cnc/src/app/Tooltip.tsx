import { useEffect, useRef, useState } from 'react';

interface Tip { text: string; keys?: string; more?: string; x: number; y: number; side: 'right' | 'below' | 'above' }

/** Where a tooltip goes: beside the toolbox's tools, else under the control, or over it near the bottom of the screen. */
function place(el: Element): Pick<Tip, 'x' | 'y' | 'side'> {
  const r = el.getBoundingClientRect();
  if (el.closest('.toolbox') && r.left < innerWidth / 3 && r.bottom < innerHeight - 80) return { x: r.right + 8, y: r.top + r.height / 2, side: 'right' };
  if (r.bottom > innerHeight - 70) return { x: r.left + r.width / 2, y: r.top - 6, side: 'above' };
  return { x: r.left + r.width / 2, y: r.bottom + 6, side: 'below' };
}

/**
 * One tooltip for the whole app. Any element with `data-tip` gets it on hover (after a short pause) or on keyboard
 * focus, with its shortcut from `data-keys` and an extra line from `data-tip-more`. It lives outside every panel, so
 * a scrolling dock or toolbar never clips it.
 */
export function TooltipHost() {
  const [tip, setTip] = useState<Tip | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const current = useRef<Element | null>(null);
  useEffect(() => {
    const show = (el: Element, delay: number) => {
      clearTimeout(timer.current);
      current.current = el;
      timer.current = setTimeout(() => {
        if (current.current !== el || !el.isConnected) return;
        const text = el.getAttribute('data-tip');
        if (text) setTip({ text, keys: el.getAttribute('data-keys') ?? undefined, more: el.getAttribute('data-tip-more') ?? undefined, ...place(el) });
      }, delay);
    };
    const hide = () => { clearTimeout(timer.current); current.current = null; setTip(null); };
    const over = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const el = (e.target as Element).closest?.('[data-tip]');
      if (el && el !== current.current) show(el, 450);
      else if (!el && current.current) hide();
    };
    const focus = (e: FocusEvent) => {
      const el = (e.target as Element).closest?.('[data-tip]');
      if (el && (el as HTMLElement).matches(':focus-visible')) show(el, 150); else hide();
    };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') hide(); };
    document.addEventListener('pointerover', over);
    document.addEventListener('pointerdown', hide, true);
    document.addEventListener('focusin', focus);
    document.addEventListener('focusout', hide);
    document.addEventListener('scroll', hide, true);
    document.addEventListener('keydown', key);
    return () => {
      clearTimeout(timer.current);
      document.removeEventListener('pointerover', over);
      document.removeEventListener('pointerdown', hide, true);
      document.removeEventListener('focusin', focus);
      document.removeEventListener('focusout', hide);
      document.removeEventListener('scroll', hide, true);
      document.removeEventListener('keydown', key);
    };
  }, []);
  if (!tip) return null;
  return (
    <div className={'tooltip ' + tip.side} role="tooltip" style={{ left: tip.x, top: tip.y }} data-testid="tooltip">
      <span>{tip.text}</span>{tip.keys && <kbd>{tip.keys}</kbd>}
      {tip.more && <small>{tip.more}</small>}
    </div>
  );
}
