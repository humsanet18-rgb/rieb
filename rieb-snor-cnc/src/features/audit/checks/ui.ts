import { uiStore } from '../../../stores/ui-store';
import { auditStore } from '../audit-store';
import type { CheckDef } from '../types';
import { appElements, describe, fail, manual, pass, plural, skip, visible, warn } from './util';

const INTERACTIVE = 'button, a[href], input:not([type="hidden"]), select, textarea, [role="button"], [role="tab"], [role="menuitem"], [role="checkbox"], [role="switch"]';

/** The name a screen reader would announce, simplified: aria-label, aria-labelledby, a label, text, title, alt. */
function accessibleName(el: HTMLElement): string {
  const aria = el.getAttribute('aria-label');
  if (aria?.trim()) return aria.trim();
  const by = el.getAttribute('aria-labelledby');
  if (by) { const t = by.split(/\s+/).map(id => document.getElementById(id)?.textContent ?? '').join(' ').trim(); if (t) return t; }
  if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) {
    const label = [...(el.labels ?? [])].map(l => l.textContent ?? '').join(' ').trim();
    if (label) return label;
    if (el instanceof HTMLInputElement && ['submit', 'button', 'reset'].includes(el.type) && el.value) return el.value;
  }
  const text = (el.textContent ?? '').trim();
  if (text) return text;
  const title = el.getAttribute('title');
  if (title?.trim()) return title.trim();
  const img = el.querySelector('img[alt]');
  return img?.getAttribute('alt')?.trim() ?? '';
}

const screenOf = (w: number) => (w < 600 ? 'phone' : w < 1024 ? 'tablet' : 'desktop');

export const uiChecks: CheckDef[] = [
  {
    id: 'ui.overflow', category: 'ui', kind: 'auto', title: 'audit.c.overflow', severity: 'medium', component: 'src/styles (layout)',
    explain: 'At the window’s current size, nothing may stick out sideways: no horizontal page scroll, and the top bar’s content must fit in it.',
    recommend: 'Find the element named in the evidence and let it shrink, wrap or move into the ☰ menu at this width.',
    run: async () => {
      const w = window.innerWidth, doc = document.documentElement, over = doc.scrollWidth - doc.clientWidth;
      const ev = [`Window ${w} × ${window.innerHeight} px (${screenOf(w)}), screen: ${uiStore.get().section}`, `Page wider than the window by: ${Math.max(0, over)} px`];
      const bar = appElements('[data-testid="topbar"]')[0];
      if (bar) ev.push(`Top bar content overflow: ${Math.max(0, bar.scrollWidth - bar.clientWidth)} px`);
      // Inside a strip that scrolls sideways (the property bar on a phone) and itself fits, content is meant to run past
      // the edge: it is reached by scrolling the strip. Content cut off by overflow: hidden cannot be reached, so it counts.
      const contained = (e: Element) => {
        for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) {
          if (/^(auto|scroll)$/.test(getComputedStyle(a).overflowX) && a.getBoundingClientRect().right <= w + 1) return true;
        }
        return false;
      };
      const wide = appElements('body *').filter(e => visible(e) && !e.closest('.ws-canvas, .design-wrap, svg, canvas') && e.getBoundingClientRect().right > w + 1 && getComputedStyle(e).position !== 'fixed' && !contained(e)).slice(0, 10);
      ev.push(...wide.map(e => `Past the right edge: ${describe(e)} (right ${Math.round(e.getBoundingClientRect().right)} px)`));
      const bad = over > 1 || (bar && bar.scrollWidth - bar.clientWidth > 1);
      return bad ? fail(`The layout overflows at ${w} px wide.`, ev) : wide.length ? warn(`No page scroll, but ${plural(wide.length, 'element')} reach past the right edge.`, ev) : pass(`Nothing overflows at ${w} px wide (${screenOf(w)}).`, ev);
    }
  },
  {
    id: 'ui.names', category: 'ui', kind: 'auto', title: 'audit.c.names', severity: 'medium', component: 'Buttons and fields on screen',
    explain: 'Every visible button, link and field needs a name a screen reader can announce (its text, a label or aria-label). Icon-only buttons are the usual gap.',
    recommend: 'Give the control an aria-label in both languages (the IconButton component does this for you).',
    run: async () => {
      const list = appElements(INTERACTIVE).filter(visible);
      const nameless = list.filter(e => !accessibleName(e));
      const ev = [`Visible controls checked: ${list.length}`, ...nameless.slice(0, 20).map(e => `No name: ${describe(e)}`)];
      return nameless.length ? fail(`${plural(nameless.length, 'control')} of ${list.length} have no accessible name.`, ev) : pass(`All ${plural(list.length, 'visible control')} have an accessible name.`, ev);
    }
  },
  {
    id: 'ui.ids', category: 'ui', kind: 'auto', title: 'audit.c.ids', severity: 'low', component: 'Page markup',
    explain: 'Each id may appear once. Labels, aria-labelledby and focus return find elements by id, so a duplicate makes them point at the wrong one.',
    recommend: 'Use React’s useId() for ids inside components that can appear twice.',
    run: async () => {
      const seen = new Map<string, number>();
      for (const e of appElements('[id]')) seen.set(e.id, (seen.get(e.id) ?? 0) + 1);
      const dup = [...seen].filter(([, n]) => n > 1);
      return dup.length ? fail(`${plural(dup.length, 'id')} used more than once.`, dup.map(([id, n]) => `#${id} × ${n}`)) : pass(`All ${plural(seen.size, 'id')} on the page are unique.`);
    }
  },
  {
    id: 'ui.images', category: 'ui', kind: 'auto', title: 'audit.c.images', severity: 'low', component: 'Images on screen',
    explain: 'Every image needs an alt text, or alt="" when it is only decoration, so screen readers neither skip content nor read file names.',
    recommend: 'Add alt to the image named in the evidence.',
    run: async () => {
      const imgs = appElements<HTMLImageElement>('img'), bad = imgs.filter(i => !i.hasAttribute('alt'));
      return bad.length ? fail(`${plural(bad.length, 'image')} without alt text.`, bad.map(describe)) : pass(imgs.length ? `All ${plural(imgs.length, 'image')} have alt text.` : 'No images on this screen.');
    }
  },
  {
    id: 'ui.keyboard-order', category: 'ui', kind: 'auto', title: 'audit.c.tabOrder', severity: 'low', component: 'Page markup (tabindex)',
    explain: 'A tabindex above 0 forces an element out of the natural order, so Tab jumps around the screen unpredictably.',
    recommend: 'Use tabindex 0 or -1 only, and order the markup the way it should be read.',
    run: async () => {
      const bad = appElements('[tabindex]').filter(e => Number(e.getAttribute('tabindex')) > 0);
      return bad.length ? warn(`${plural(bad.length, 'element')} use a positive tabindex.`, bad.map(e => `${describe(e)} tabindex=${e.getAttribute('tabindex')}`)) : pass('The Tab order follows the page; no positive tabindex.');
    }
  },
  {
    id: 'ui.touch', category: 'ui', kind: 'auto', title: 'audit.c.touch', severity: 'low', component: 'Controls on touch screens',
    explain: 'On phones and touch screens, controls need at least 24 × 24 px (WCAG 2.5.8) so a finger hits the right one.',
    recommend: 'Enlarge the controls listed, or add space around them, at touch and phone sizes.',
    run: async () => {
      const coarse = matchMedia('(pointer: coarse)').matches, narrow = window.innerWidth < 600;
      if (!coarse && !narrow) return skip('Checked on touch screens and phone widths only; this window is neither.');
      const list = appElements(INTERACTIVE).filter(visible).filter(e => !(e instanceof HTMLInputElement && ['checkbox', 'radio'].includes(e.type) && e.labels?.length));
      const small = list.filter(e => { const r = e.getBoundingClientRect(); return r.width < 24 || r.height < 24; });
      return small.length ? warn(`${plural(small.length, 'control')} smaller than 24 × 24 px.`, small.slice(0, 20).map(e => { const r = e.getBoundingClientRect(); return `${describe(e)}: ${Math.round(r.width)} × ${Math.round(r.height)} px`; }))
        : pass(`All ${plural(list.length, 'control')} are at least 24 × 24 px.`);
    }
  },
  {
    id: 'ui.khmer', category: 'ui', kind: 'auto', title: 'audit.c.khmerText', severity: 'medium', component: 'src/styles/app.css (fonts, line height)',
    explain: 'Khmer needs a Khmer font and more line height than Latin script, because subscripts and vowels stack above and below. The page language must also be set so the browser picks the right font and line breaking.',
    recommend: 'Keep a Khmer font first in the body font list and a line height of at least 1.5 for Khmer text.',
    run: async () => {
      const lang = uiStore.get().lang, html = document.documentElement.lang, body = getComputedStyle(document.body);
      const size = parseFloat(body.fontSize), lh = body.lineHeight === 'normal' ? NaN : parseFloat(body.lineHeight) / size;
      const khmerFont = /battambang|khmer|moul|kantumruy|hanuman|siemreap|noto sans khmer/i.test(body.fontFamily);
      const ev = [`Interface language: ${lang}; page lang attribute: ${html || '(none)'}`, `Body font: ${body.fontFamily}`, `Body size: ${size}px; line height: ${Number.isNaN(lh) ? 'normal' : lh.toFixed(2)}`];
      const problems = [html !== lang && 'the page language attribute does not match', !khmerFont && 'no Khmer font in the body font list', size < 13 && 'body text is under 13 px', !Number.isNaN(lh) && lh < 1.4 && 'line height is under 1.4'].filter(Boolean) as string[];
      return problems.length ? fail(`Khmer readability: ${problems.join('; ')}.`, ev) : pass(`Khmer text has its font, ${size}px size, room for stacked marks${Number.isNaN(lh) ? '' : ` (line height ${lh.toFixed(2)})`} and the right language.`, ev);
    }
  },
  {
    id: 'ui.dialogs', category: 'ui', kind: 'auto', title: 'audit.c.dialogs', severity: 'low', component: 'src/components/modal.tsx',
    explain: 'Open windows (other than this one) must have a name for screen readers and be real modal dialogs that keep focus inside.',
    recommend: 'Use the Modal component, which names the window after its title.',
    run: async () => {
      const open = appElements<HTMLDialogElement>('dialog[open]');
      if (!open.length) return skip('No other window is open behind this one.');
      const ev = open.map(d => `${describe(d)}: name “${accessibleName(d) ? (d.getAttribute('aria-label') ?? document.getElementById(d.getAttribute('aria-labelledby') ?? '')?.textContent ?? '').trim() : ''}”`);
      const nameless = open.filter(d => !d.getAttribute('aria-label') && !d.getAttribute('aria-labelledby'));
      return nameless.length ? fail(`${plural(nameless.length, 'window')} without a name.`, ev) : pass(`${plural(open.length, 'open window')} named.`, ev);
    }
  },
  {
    id: 'ui.sizes', category: 'ui', kind: 'manual', title: 'audit.c.sizes', severity: 'medium', component: 'Desktop, tablet and phone layouts',
    explain: 'The layout checks above only see the window’s current size. Desktop (1024 px and wider), tablet (600–1023 px) and phone (under 600 px) each need a run; this lists which sizes have a passing layout check in the audit history of this browser.',
    recommend: 'Resize the window (or open the app on a tablet and a phone) and run the UI audit again at each size. Automated layout tests at 360–1920 px are in tests/e2e.',
    run: async () => {
      const covered = new Map<string, string>();
      // This window counts when nothing overflows now; earlier sizes come from the stored runs.
      const now = screenOf(window.innerWidth), doc = document.documentElement, bar = appElements('[data-testid="topbar"]')[0];
      if (doc.scrollWidth - doc.clientWidth <= 1 && (!bar || bar.scrollWidth - bar.clientWidth <= 1)) covered.set(now, `${window.innerWidth} × ${window.innerHeight} now`);
      for (const run of auditStore.get().history) {
        const r = run.results.find(x => x.id === 'ui.overflow');
        if (r?.status === 'pass' && !covered.has(run.environment.screen)) covered.set(run.environment.screen, `${run.environment.viewport} on ${new Date(r.checkedAt).toLocaleDateString('en-GB')}`);
      }
      const ev = (['desktop', 'tablet', 'phone'] as const).map(s => `${covered.has(s) ? '✓' : '–'} ${s}${covered.has(s) ? `: ${covered.get(s)}` : ': not audited yet'}`);
      const missing = (['desktop', 'tablet', 'phone'] as const).filter(s => !covered.has(s));
      return missing.length ? manual(`Not yet audited at: ${missing.join(', ')}. Now at ${screenOf(window.innerWidth)} width.`, ev) : pass('A passing layout check is recorded at desktop, tablet and phone sizes.', ev);
    }
  },
  {
    id: 'ui.keyboard', category: 'ui', kind: 'manual', title: 'audit.c.keyboard', severity: 'medium', component: 'Menus, windows, canvas',
    explain: 'Whether everything can be done with the keyboard (Tab, arrows, Enter, Esc) needs a person; the automated browser tests cover the menus and the main windows only.',
    recommend: 'Without a mouse: open a document, use File → Open, delete and restore a project, open the Machine window and close it with Esc; focus must stay visible and return where it was.',
    run: async () => manual('Needs a person at the keyboard.')
  }
];
