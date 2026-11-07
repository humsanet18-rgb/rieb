import { useEffect, useRef } from 'react';
import { LengthField, useLength } from '../../app/units';
import { useT, type Key } from '../../app/i18n';
import { Icon } from '../../components/icons';
import { Check } from '../../components/ui';
import { useStore } from '../../stores/store';
import { openModal } from '../../stores/ui-store';
import { canOutline } from '../text/outline-fonts';
import { FontPicker, useTextFontStyle } from '../text/FontPicker';
import { editText, fontOf, inputKey, MAX_CHARS, MAX_HEIGHT, MAX_TRACKING, MIN_HEIGHT, MIN_TRACKING, scanFonts, textProblems, textStore } from '../text/text-store';
import { command, isEnabled } from './commands';
import { designStore } from './design-store';
import { useCommandStates } from './MenuBar';
import { cancelTextEdit, convertToCurves, editedItem, refreshPreview, setTextRows, setTextWidth, textTool, usingRows, type TextField } from './text-tool';
import { TextRowsForm } from './TextRowsForm';

/** A command as a labelled button; disabled when the command cannot run. */
export function CmdButton({ id, primary, testId, label }: { id: string; primary?: boolean; testId?: string; label?: Key }) {
  const { t } = useT();
  const c = command(id)!;
  useCommandStates([id]);
  return (
    <button type="button" className={'btn' + (primary ? ' primary' : '')} disabled={!isEnabled(c)} onClick={c.run} data-testid={testId ?? `prop-${id}`}
      title={c.keys ? `${t(label ?? c.label)} (${c.keys})` : undefined}>
      {c.icon && <Icon name={c.icon} size={16} />}{t(label ?? c.label)}
    </button>
  );
}

const FIELD_ID: Record<TextField, string> = { text: 'tt-text', font: 'tt-font', glyph: 'tt-glyph', height: 'tt-height', align: 'tt-align-center', spacing: 'tt-linegap' };

/**
 * One text: everything a normal Khmer lettering job needs, in order, with the result live on the canvas.
 * Type → font → reference letter and height → Convert to curves. Letter spacing and joining are under Advanced.
 */
function OneTextForm() {
  const { t } = useT();
  const s = useStore(textStore, x => x);
  const tool = useStore(textTool, x => x);
  const advanced = useRef<HTMLDetailsElement>(null);
  const key = inputKey(s), font = fontOf(s), problems = textProblems(s);
  const exact = !!font && canOutline(font);
  useEffect(scanFonts, []);
  // Live preview: shape again shortly after the last change.
  useEffect(() => {
    const id = setTimeout(() => void refreshPreview(), 120);
    return () => clearTimeout(id);
  }, [key, s.fonts]);
  // A toolbox button asked for one field.
  useEffect(() => {
    if (!tool.focus) return;
    if (tool.focus.field === 'spacing' && advanced.current) advanced.current.open = true;
    const el = document.querySelector<HTMLElement>(`[data-testid="${FIELD_ID[tool.focus.field]}"]`);
    el?.focus();
    el?.closest('.field, .tt-row')?.classList.add('flash-section');
    const id = setTimeout(() => el?.closest('.field, .tt-row')?.classList.remove('flash-section'), 1200);
    return () => clearTimeout(id);
  }, [tool.focus]);

  const r = tool.preview?.key === key ? tool.preview.result : null;
  const fontStyle = useTextFontStyle();
  const L = useLength();
  const err = tool.error ?? (s.error && s.error.startsWith('font') ? s.error : null);
  const editing = editedItem(tool);

  return (
    <>
      <p className="hint">{t(editing ? 'tt.editingHint' : 'tt.panelHint')}</p>
      <div className="field wide">
        <label htmlFor="tt-text">{t('tt.text')}</label>
        <textarea id="tt-text" className="khmer-input tt-input" style={fontStyle} rows={3} value={s.text} maxLength={MAX_CHARS + 50} lang="km" spellCheck={false} data-testid="tt-text"
          placeholder="សួស្តី" aria-invalid={problems.text === 'long'} onChange={e => editText({ text: e.target.value })}
          onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void convertToCurves(); } }} />
        <small className={s.text.length > MAX_CHARS ? 'field-error' : 'hint'}>{t('text.chars', { n: s.text.length, max: MAX_CHARS })} · {t('tt.newLine')}</small>
      </div>
      <div className="field wide">
        <label htmlFor="tt-font">{t('tt.font')}</label>
        <FontPicker id="tt-font" testId="tt-font" />
        <small className={'tt-method ' + (exact ? 'ok' : 'warn')} data-testid="tt-method">
          <Icon name={exact ? 'ok' : 'info'} size={14} />{t(exact ? 'tt.method.exact' : 'tt.method.traced')}
        </small>
      </div>
      <div className="field-grid">
        <div className="field">
          <label htmlFor="tt-glyph">{t('tt.refGlyph')}</label>
          <input id="tt-glyph" type="text" className="glyph-input" style={fontStyle} value={s.refGlyph} maxLength={4} lang="km" aria-invalid={problems.settings === 'glyph'}
            onChange={e => editText({ refGlyph: e.target.value })} data-testid="tt-glyph" />
        </div>
        <LengthField label={t('tt.height')} value={s.refHeight} min={MIN_HEIGHT} max={MAX_HEIGHT} step={1} testId="tt-height"
          onChange={v => { if (v !== null) editText({ refHeight: v }); }} />
      </div>
      <p className="ref-explain"><Icon name="ruler" size={16} /><span>{t('text.refHint', { glyph: s.refGlyph.trim() || 'ក', h: L.show(s.refHeight) })}</span></p>
      {r && <LengthField label={t('ins.text.width')} value={Math.round(r.width * 100) / 100} min={1} max={100000} step={1} testId="tt-width" tip={t('ins.text.widthTip')}
        onChange={v => { if (v !== null) setTextWidth(v); }} />}
      <div className="field wide">
        <span className="label-row"><span id="tt-align-label">{t('tt.align')}</span></span>
        <div className="segmented" role="radiogroup" aria-labelledby="tt-align-label">
          {(['left', 'center', 'right'] as const).map(a => (
            <label key={a} className={s.align === a ? 'on' : ''}>
              <input type="radio" name="tt-align" checked={s.align === a} onChange={() => editText({ align: a })} data-testid={`tt-align-${a}`} />
              <Icon name={a === 'left' ? 'alignLeft' : a === 'right' ? 'alignRight' : 'alignCenter'} size={16} /><span className="sr">{t(`text.align.${a}`)}</span>
            </label>
          ))}
        </div>
      </div>
      <LengthField label={t('tt.lineGap')} value={s.lineGap} min={0} max={1000} step={1} testId="tt-linegap" onChange={v => { if (v !== null) editText({ lineGap: v }); }} />

      {r && (
        <dl className="stats tt-stats" data-testid="tt-stats">
          <div><dt>{t('tt.stat.size')}</dt><dd data-testid="tt-size">{L.fmt(r.width)} × {L.show(r.height)}</dd></div>
          <div><dt>{t('tt.stat.ref', { glyph: s.refGlyph.trim() })}</dt><dd data-testid="tt-ref">{L.show(r.refMeasured, 2)}</dd></div>
          <div><dt>{t('tt.stat.lines')}</dt><dd>{r.lines}</dd></div>
        </dl>
      )}
      {problems.settings === 'height' && <p className="notice bad">{t('text.heightRange', { min: MIN_HEIGHT, max: MAX_HEIGHT })}</p>}
      {problems.settings === 'glyph' && <p className="notice bad">{t('text.glyphRange')}</p>}
      {problems.text === 'long' && <p className="notice bad">{t('text.tooLong', { max: MAX_CHARS })}</p>}
      {err && <p className="notice bad" role="alert" data-testid="tt-error">{err === 'missing' ? t('tt.err.missing', { chars: tool.detail }) : t(`text.err.${err}` as Key)}</p>}

      <details ref={advanced} className="advanced" data-testid="tt-advanced">
        <summary>{t('tt.advanced')}</summary>
        <div className="advanced-body">
          <LengthField label={t('tt.tracking')} value={s.tracking} min={MIN_TRACKING} max={MAX_TRACKING} step={1} testId="tt-tracking" disabled={!exact}
            onChange={v => { if (v !== null) editText({ tracking: v }); }} tip={t('tt.trackingTip')} />
          <Check label={t('tt.join')} checked={s.join || !exact} onChange={join => editText({ join })} testId="tt-join" />
          <p className="hint small">{t(exact ? 'tt.joinHint' : 'tt.joinTraced')}</p>
          <button type="button" className="link" onClick={() => openModal('text')} data-testid="tt-open-window">{t('tt.openWindow')}</button>
        </div>
      </details>

      <div className="props-actions">
        <button type="button" className="btn primary block" disabled={!!problems.text || !!problems.settings || tool.busy || !font} onClick={() => void convertToCurves()} data-testid="tt-convert">
          <Icon name="curves" size={16} />{tool.busy ? t('tt.converting') : t(editing ? 'tt.update' : 'tt.convert')}
        </button>
        {editing && <button type="button" className="btn block" onClick={() => { cancelTextEdit(); designStore.patch({ tool: 'pick' }); }} data-testid="tt-cancel-edit">{t('tt.cancelEdit')}</button>}
      </div>
    </>
  );
}

/** The Text tool's panel: one text, or several kinds of text in rows. Changing existing curves needs no such choice. */
export function TextToolPanel() {
  const { t } = useT();
  const rows = useStore(textTool, usingRows), editing = useStore(textTool, s => !!editedItem(s));
  return (
    <div className="props-body tt-panel" data-testid="text-tool-panel">
      {!editing && (
        <div className="field wide">
          <span className="label-row"><span id="tt-mode-label">{t('tt.mode')}</span></span>
          <div className="segmented" role="radiogroup" aria-labelledby="tt-mode-label">
            {[false, true].map(many => (
              <label key={String(many)} className={rows === many ? 'on' : ''}>
                <input type="radio" name="tt-mode" checked={rows === many} onChange={() => setTextRows(many)} data-testid={many ? 'tt-mode-many' : 'tt-mode-one'} />
                <span>{t(many ? 'tt.mode.many' : 'tt.mode.one')}</span>
              </label>
            ))}
          </div>
        </div>
      )}
      {rows ? <TextRowsForm /> : <OneTextForm />}
    </div>
  );
}
