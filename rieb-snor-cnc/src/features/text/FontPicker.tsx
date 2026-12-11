import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useT, type Key } from '../../app/i18n';
import { Icon } from '../../components/icons';
import { useStore } from '../../stores/store';
import { uiStore } from '../../stores/ui-store';
import { fallbackFont } from './font-info';
import { ensureFace, type FontChoice } from './render';
import { addFontFile, editText, fontOf, readLocalFonts, textStore } from './text-store';

const GROUPS = ['bundled', 'local', 'system', 'file'] as const;

/** Font Studio: search, previews, favourites and each font's details. */
export const openFontStudio = () => uiStore.patch({ dialog: { design: 'fonts' } });

/**
 * The style that shows text in a font, for the text and reference-letter boxes. Lazily loaded fonts are added to the
 * page first; until then the box keeps the interface font. English letters a Khmer font lacks show in the English
 * font they will be cut in.
 */
export function useFontStyle(font: FontChoice | null | undefined): CSSProperties | undefined {
  const [ready, setReady] = useState<string | null>(null);
  const extra = font ? fallbackFont(font) : undefined;
  useEffect(() => {
    if (!font) return;
    let live = true;
    Promise.all([ensureFace(font), extra && ensureFace(extra).catch(() => undefined)]).then(() => { if (live) setReady(font.id); }, () => undefined);
    return () => { live = false; };
  }, [font, extra]);
  if (!font || ready !== font.id) return undefined;
  return { fontFamily: `"${font.family}"${extra ? `, "${extra.family}"` : ''}, var(--sans)`, fontWeight: font.weight };
}

/** The same for the font chosen in the Text tool. */
export const useTextFontStyle = (): CSSProperties | undefined => useFontStyle(useStore(textStore, s => fontOf(s)));

/**
 * The font list, grouped by where each font comes from, with buttons to read this computer's fonts and to load a
 * font file. `compact` is the property-bar version: the list only. It sets the Text tool's font, unless given a
 * `value` and `onChange` of its own (`missing` is then what to show for a font that is not on the list).
 */
export function FontPicker({ id, testId, compact, browse, value, onChange, missing }: {
  id?: string; testId: string; compact?: boolean; browse?: boolean; value?: string; onChange?: (id: string) => void; missing?: string;
}) {
  const { t } = useT();
  const fonts = useStore(textStore, s => s.fonts), current = useStore(textStore, s => s.fontId);
  const fontId = value ?? current;
  const input = useRef<HTMLInputElement>(null);
  const groups = GROUPS.map(src => ({ src, list: fonts.filter(f => f.source === src) })).filter(g => g.list.length);
  const select = (
    <select id={id} value={fontId} onChange={e => (onChange ? onChange(e.target.value) : editText({ fontId: e.target.value }))} data-testid={testId}>
      {/* Without this the browser would show the first font on the list as if it were the one in use. */}
      {missing && !fonts.some(f => f.id === fontId) && <option value={fontId} disabled>{missing}</option>}
      {groups.map(g => (
        <optgroup key={g.src} label={t(`text.font.${g.src}` as Key)}>
          {g.list.map(f => <option key={f.id} value={f.id}>{f.label}</option>)}
        </optgroup>
      ))}
    </select>
  );
  const studio = (
    <button type="button" className="icon-btn" title={t('fs.open')} aria-label={t('fs.open')} onClick={openFontStudio} data-testid={`${testId}-browse`}>
      <Icon name="font" size={18} />
    </button>
  );
  if (compact) return browse ? <>{select}{studio}</> : select;
  return (
    <>
      <div className="tt-row">
        {select}
        {studio}
        <button type="button" className="icon-btn" title={t('text.font.upload')} aria-label={t('text.font.upload')} onClick={() => input.current?.click()} data-testid={`${testId}-upload`}>
          <Icon name="upload" size={18} />
        </button>
        <input ref={input} type="file" accept=".ttf,.otf,.woff,.woff2" hidden data-testid={`${testId}-input`}
          onChange={e => { const f = e.target.files?.[0]; if (f) void addFontFile(f); e.target.value = ''; }} />
      </div>
      <LocalFontsButton testId={`${testId}-local`} />
    </>
  );
}

/** Offers to read this computer's fonts, where the browser can and the person has not answered yet. */
export function LocalFontsButton({ testId }: { testId: string }) {
  const { t } = useT();
  const local = useStore(textStore, s => s.localFonts);
  if (local === 'denied') return <small className="hint" data-testid={`${testId}-denied`}>{t('text.font.localDenied')}</small>;
  if (local !== 'ask' && local !== 'loading') return null;
  return (
    <button type="button" className="btn small font-local" disabled={local === 'loading'} onClick={() => void readLocalFonts()} data-testid={testId}>
      <Icon name="font" size={16} />{t(local === 'loading' ? 'text.font.localLoading' : 'text.font.useLocal')}
    </button>
  );
}
