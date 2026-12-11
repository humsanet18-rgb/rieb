import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useT, type Key } from '../../app/i18n';
import { Icon } from '../../components/icons';
import { Modal } from '../../components/modal';
import { useStore } from '../../stores/store';
import { uiStore } from '../../stores/ui-store';
import { LocalFontsButton } from './FontPicker';
import { checkLetters, fontCategory, type FontCategory, type KhmerCheck } from './font-info';
import { fontPrefs, toggleFavourite } from './font-prefs';
import { canOutline } from './outline-fonts';
import { ensureFace, type FontChoice } from './render';
import { addFontFile, editText, removeFont, textStore } from './text-store';

type Filter = 'all' | 'recent' | 'favourites' | 'khmer' | 'english' | FontCategory | 'local' | 'file';
const FILTERS: Filter[] = ['all', 'recent', 'favourites', 'khmer', 'english', 'text', 'title', 'hand', 'local', 'file'];
const SAMPLE = 'កខគឃង សួស្តី ១២៣';
/** What an English font shows when nothing is typed: it has no Khmer letters to show. */
const LATIN_SAMPLE = 'ABC abc 123';
/** The sample for a font: the typed text, or letters the font has. */
const sampleFor = (f: FontChoice, typed: string, khmer: string) => typed || (f.script === 'latin' ? LATIN_SAMPLE : khmer);

const close = () => uiStore.patch({ dialog: null });

/** The fonts that match a search and a filter, in the list's order. */
function useFontList(q: string, filter: Filter): FontChoice[] {
  const fonts = useStore(textStore, s => s.fonts);
  const prefs = useStore(fontPrefs, s => s);
  return useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const byId = new Map(fonts.map(f => [f.id, f]));
    const base = filter === 'recent' ? prefs.recent.map(id => byId.get(id)).filter((f): f is FontChoice => !!f)
      : filter === 'favourites' ? fonts.filter(f => prefs.favourites.includes(f.id))
        : filter === 'local' ? fonts.filter(f => f.source === 'local' || f.source === 'system')
          : filter === 'file' ? fonts.filter(f => f.source === 'file')
            : filter === 'khmer' ? fonts.filter(f => f.script !== 'latin')
              : filter === 'english' ? fonts.filter(f => f.script === 'latin')
                : filter === 'all' ? fonts : fonts.filter(f => f.script !== 'latin' && fontCategory(f) === filter);
    return base.filter(f => words.every(w => f.label.toLowerCase().includes(w)));
  }, [fonts, filter, q, prefs]);
}

/** Shows its sample in the font once the row scrolls into view, so a long list does not download every font. */
export function FontSample({ font, text, big }: { font: FontChoice; text: string; big?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [ready, setReady] = useState(!font.lazy && font.source !== 'local');
  useEffect(() => {
    if (ready) return;
    const el = ref.current;
    if (!el) return;
    let live = true;
    const io = new IntersectionObserver(entries => {
      if (!entries.some(e => e.isIntersecting)) return;
      io.disconnect();
      ensureFace(font).then(() => { if (live) setReady(true); }, () => undefined);
    });
    io.observe(el);
    return () => { live = false; io.disconnect(); };
  }, [font, ready]);
  return (
    <span ref={ref} className={'fs-sample' + (big ? ' big' : '') + (ready ? '' : ' loading')} lang="km"
      style={ready ? { fontFamily: `"${font.family}", var(--sans)`, fontWeight: font.weight } : undefined}>{text}</span>
  );
}

function Details({ font, typed, onUse }: { font: FontChoice; typed: string; onUse: () => void }) {
  const { t } = useT();
  const fav = useStore(fontPrefs, s => s.favourites.includes(font.id));
  const [check, setCheck] = useState<{ khmer: KhmerCheck; latin: KhmerCheck } | null | 'busy'>('busy');
  useEffect(() => {
    let live = true;
    setCheck('busy');
    checkLetters(font).then(c => { if (live) setCheck(c); });
    return () => { live = false; };
  }, [font]);
  const row = (c: KhmerCheck | undefined, ok: Key, lang: string) => check === 'busy' ? '…' : check === null || !c ? t('fs.khmer.unknown')
    : c.missing.length === c.total ? <span className="warn">{t('fs.letters.none')}</span>
      : c.missing.length ? <span className="warn">{t('fs.khmer.missing', { n: c.missing.length, total: c.total })} <span lang={lang}>{c.missing.join(' ')}</span></span>
        : <span className="ok">{t(ok, { total: c.total })}</span>;
  const exact = canOutline(font);
  return (
    <section className="fs-details" aria-label={font.label} data-testid="fs-details">
      <h3>{font.label}</h3>
      {/* Keyed by font, so a newly picked font is loaded before it is shown rather than taking the last one's ready state. */}
      <FontSample key={font.id} font={font} text={sampleFor(font, typed, SAMPLE)} big />
      <dl className="fs-meta">
        <div><dt>{t('fs.source')}</dt><dd data-testid="fs-source">{t(`text.font.${font.source}` as Key)}</dd></div>
        <div><dt>{t('fs.outlines')}</dt><dd className={exact ? 'ok' : 'warn'}>{t(exact ? 'tt.method.exact' : 'fs.traced')}</dd></div>
        {font.licence && <div><dt>{t('fs.licence')}</dt><dd data-testid="fs-licence">{font.licence}</dd></div>}
        {font.file && <div><dt>{t('fs.file')}</dt><dd className="mono">{font.file.split('/').pop()}</dd></div>}
        <div><dt>{t('fs.khmer')}</dt><dd data-testid="fs-khmer">{row(check === 'busy' || !check ? undefined : check.khmer, 'fs.khmer.ok', 'km')}</dd></div>
        <div><dt>{t('fs.latin')}</dt><dd data-testid="fs-latin">{row(check === 'busy' || !check ? undefined : check.latin, 'fs.latin.ok', 'en')}</dd></div>
      </dl>
      <div className="btn-row">
        <button type="button" className="btn primary" onClick={onUse} data-testid="fs-use"><Icon name="check" size={16} />{t('fs.use')}</button>
        <button type="button" className={'btn' + (fav ? ' on' : '')} aria-pressed={fav} onClick={() => toggleFavourite(font.id)} data-testid="fs-fav">
          <Icon name="star" size={16} />{t(fav ? 'fs.unfav' : 'fs.fav')}
        </button>
        {font.source === 'file' && (
          <button type="button" className="btn danger" onClick={() => removeFont(font.id)} data-testid="fs-remove"><Icon name="trash" size={16} />{t('fs.remove')}</button>
        )}
      </div>
    </section>
  );
}

/**
 * Font Studio and Font Manager in one window: search and narrow the fonts, see each in itself, check its Khmer
 * and English letters, then use it. Favourites and recent fonts are kept on this device.
 */
export function FontStudio() {
  const { t } = useT();
  const fonts = useStore(textStore, s => s.fonts), current = useStore(textStore, s => s.fontId);
  const typed = useStore(textStore, s => s.text.trim().split('\n')[0].slice(0, 40));
  const prefs = useStore(fontPrefs, s => s);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [picked, setPicked] = useState(current);
  const fileInput = useRef<HTMLInputElement>(null);
  const list = useFontList(q, filter);
  const font = fonts.find(f => f.id === picked) ?? fonts.find(f => f.id === current);
  const use = (f: FontChoice | undefined) => { if (!f) return; editText({ fontId: f.id }); close(); };
  const onKey = (e: KeyboardEvent) => {
    const i = list.findIndex(f => f.id === picked);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = list[Math.max(0, Math.min(list.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))];
      if (next) { setPicked(next.id); document.getElementById(`fs-${next.id}`)?.scrollIntoView({ block: 'nearest' }); }
    } else if (e.key === 'Enter') { e.preventDefault(); use(list[Math.max(0, i)]); }
  };
  return (
    <Modal size="center" wide title={t('fs.title')} subtitle={t('fs.sub', { n: fonts.length })} icon="font" testId="font-studio" onClose={close}>
      <div className="fs">
        <div className="fs-browse">
          <div className="fs-search">
            <Icon name="zoom" size={16} />
            <input type="search" value={q} onChange={e => setQ(e.target.value)} onKeyDown={onKey} placeholder={t('fs.search')} aria-label={t('fs.search')}
              aria-controls="fs-list" data-autofocus data-testid="fs-search" />
          </div>
          <div className="fs-filters" role="group" aria-label={t('fs.filter')}>
            {FILTERS.map(f => (
              <button key={f} type="button" className={'chip' + (filter === f ? ' on' : '')} aria-pressed={filter === f} onClick={() => setFilter(f)} data-testid={`fs-filter-${f}`}>
                {t(`fs.f.${f}` as Key)}
              </button>
            ))}
          </div>
          <ul id="fs-list" className="fs-list" role="listbox" aria-label={t('fs.title')} data-testid="fs-list">
            {list.map(f => (
              <li key={f.id} id={`fs-${f.id}`} role="option" aria-selected={f.id === picked} className={(f.id === picked ? 'on' : '') + (f.id === current ? ' current' : '')}
                onClick={() => setPicked(f.id)} onDoubleClick={() => use(f)} data-testid={`fs-font-${f.id}`}>
                <span className="fs-name">
                  {f.label}
                  {prefs.favourites.includes(f.id) && <Icon name="star" size={12} />}
                  {f.id === current && <small>{t('fs.current')}</small>}
                </span>
                <FontSample font={f} text={sampleFor(f, typed, SAMPLE)} />
              </li>
            ))}
            {!list.length && <li className="empty-note" role="presentation">{t(filter === 'recent' ? 'fs.noneRecent' : filter === 'favourites' ? 'fs.noneFav' : 'fs.none')}</li>}
          </ul>
          <div className="fs-add">
            <button type="button" className="btn small" onClick={() => fileInput.current?.click()} data-testid="fs-upload"><Icon name="upload" size={16} />{t('text.font.upload')}</button>
            <input ref={fileInput} type="file" accept=".ttf,.otf,.woff,.woff2" hidden data-testid="fs-input"
              onChange={e => { const f = e.target.files?.[0]; if (f) void addFontFile(f).then(() => setPicked(textStore.get().fontId)); e.target.value = ''; }} />
            <LocalFontsButton testId="fs-local" />
          </div>
        </div>
        {font && <Details font={font} typed={typed} onUse={() => use(font)} />}
      </div>
    </Modal>
  );
}

/** Filters that fit the narrow dock; the rest are in Font Studio. */
const DOCK_FILTERS: Filter[] = ['all', 'khmer', 'english', 'recent', 'favourites', 'file'];

/**
 * Font management in the left dock: search, narrow the list, see each font in the typed text and pick it. Loading a
 * font file and reading this computer's fonts are here too; Font Studio adds each font's licence and Khmer letter check.
 */
export function FontManager() {
  const { t } = useT();
  const current = useStore(textStore, s => s.fontId), count = useStore(textStore, s => s.fonts.length);
  const typed = useStore(textStore, s => s.text.trim().split('\n')[0].slice(0, 24));
  const favourites = useStore(fontPrefs, s => s.favourites);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const fileInput = useRef<HTMLInputElement>(null);
  const list = useFontList(q, filter);
  const khmerSample = 'កខគ សួស្តី';
  return (
    <div className="props-body font-manager" data-testid="font-manager">
      <p className="hint">{t('dock.fonts.hint', { n: count })}</p>
      <div className="fs-search">
        <Icon name="zoom" size={16} />
        <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={t('fs.search')} aria-label={t('fs.search')} data-testid="fm-search" />
      </div>
      <div className="fs-filters" role="group" aria-label={t('fs.filter')}>
        {DOCK_FILTERS.map(f => (
          <button key={f} type="button" className={'chip' + (filter === f ? ' on' : '')} aria-pressed={filter === f} onClick={() => setFilter(f)} data-testid={`fm-filter-${f}`}>
            {t(`fs.f.${f}` as Key)}
          </button>
        ))}
      </div>
      <ul className="fs-list fm-list" role="listbox" aria-label={t('fs.title')} data-testid="fm-list">
        {list.map(f => (
          <li key={f.id} role="option" aria-selected={f.id === current} className={f.id === current ? 'on current' : ''}
            onClick={() => editText({ fontId: f.id })} data-testid={`fm-font-${f.id}`}>
            <span className="fs-name">
              {f.label}
              <button type="button" className={'fm-fav' + (favourites.includes(f.id) ? ' on' : '')} aria-pressed={favourites.includes(f.id)}
                aria-label={t(favourites.includes(f.id) ? 'fs.unfav' : 'fs.fav')} data-tip={t(favourites.includes(f.id) ? 'fs.unfav' : 'fs.fav')}
                onClick={e => { e.stopPropagation(); toggleFavourite(f.id); }}><Icon name="star" size={13} /></button>
              {f.id === current && <small>{t('fs.current')}</small>}
            </span>
            <FontSample font={f} text={sampleFor(f, typed, khmerSample)} />
          </li>
        ))}
        {!list.length && <li className="empty-note" role="presentation">{t(filter === 'recent' ? 'fs.noneRecent' : filter === 'favourites' ? 'fs.noneFav' : 'fs.none')}</li>}
      </ul>
      <div className="btn-row">
        <button type="button" className="btn small" onClick={() => fileInput.current?.click()} data-testid="fm-upload"><Icon name="upload" size={16} />{t('text.font.upload')}</button>
        <input ref={fileInput} type="file" accept=".ttf,.otf,.woff,.woff2" hidden data-testid="fm-input"
          onChange={e => { const f = e.target.files?.[0]; if (f) void addFontFile(f); e.target.value = ''; }} />
        <button type="button" className="btn small" onClick={() => uiStore.patch({ dialog: { design: 'fonts' } })} data-testid="fm-studio"><Icon name="font" size={16} />{t('fs.title')}</button>
      </div>
      <LocalFontsButton testId="fm-local" />
    </div>
  );
}
