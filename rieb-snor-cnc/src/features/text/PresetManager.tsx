import { useEffect, useId, useRef, useState, type InputHTMLAttributes } from 'react';
import { tr, useT, type Key } from '../../app/i18n';
import { LengthField, useLength } from '../../app/units';
import { Icon } from '../../components/icons';
import { SelectField } from '../../components/ui';
import { ask } from '../../stores/confirm-store';
import { useStore } from '../../stores/store';
import { addPreset, batchStore, deletePreset, editPreset, glyphOf, loadFontForPreset, movePreset } from './batch-store';
import { FontPicker, LocalFontsButton, useFontStyle } from './FontPicker';
import { MAX_LINE_GAP, MAX_PRESETS, MAX_PRESET_NAME, validGlyph, validPresetName, type TextPreset } from './presets';
import { MAX_HEIGHT, MIN_HEIGHT, textStore } from './text-store';

/** A text box that may be empty while typing: only valid values are passed on, and leaving it puts the last one back. */
function DraftInput({ value, valid, onCommit, ...rest }: { value: string; valid: (v: string) => boolean; onCommit: (v: string) => void } & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return (
    <input type="text" {...rest} value={draft} aria-invalid={!valid(draft)}
      onChange={e => { setDraft(e.target.value); if (valid(e.target.value)) onCommit(e.target.value); }}
      onBlur={() => { if (!valid(draft)) setDraft(value); }} />
  );
}

function PresetForm({ preset, i }: { preset: TextPreset; i: number }) {
  const { t } = useT();
  const L = useLength();
  const id = useId();
  const fonts = useStore(textStore, s => s.fonts), error = useStore(textStore, s => s.error);
  const font = fonts.find(f => f.id === preset.fontId);
  const fontStyle = useFontStyle(font);
  const fontInput = useRef<HTMLInputElement>(null);
  return (
    <div className="preset-form" data-testid={`preset-form-${i}`}>
      <div className="field">
        <label htmlFor={`${id}-name`}>{t('text.preset.name')}</label>
        <DraftInput id={`${id}-name`} value={preset.name} maxLength={MAX_PRESET_NAME} valid={validPresetName} onCommit={name => editPreset(preset.id, { name })} data-testid={`preset-name-${i}`} />
      </div>
      <div className="field">
        <label htmlFor={`${id}-font`}>{t('text.font')}</label>
        <FontPicker id={`${id}-font`} testId={`preset-font-${i}`} compact value={preset.fontId} missing={t('text.preset.fontMissingShort')}
          onChange={fontId => editPreset(preset.id, { fontId })} />
        <LocalFontsButton testId="text-font-local" />
      </div>
      <div className="font-sample" style={fontStyle} lang="km" aria-hidden="true">កខគ សួស្តី</div>
      <div>
        <button type="button" className="btn small" onClick={() => fontInput.current?.click()} data-testid={`preset-font-upload-${i}`}><Icon name="font" size={16} />{t('text.font.upload')}</button>
        <input ref={fontInput} type="file" accept=".ttf,.otf,.woff,.woff2" hidden data-testid={`preset-font-input-${i}`}
          onChange={e => { const f = e.target.files?.[0]; if (f) void loadFontForPreset(preset.id, f); e.target.value = ''; }} />
        <p className="hint">{t('text.font.uploadHint')}</p>
        {error?.startsWith('font') && <p className="notice bad" role="alert">{t(`text.err.${error}` as Key)}</p>}
      </div>
      <div className="fields">
        <div className="field">
          <label htmlFor={`${id}-glyph`}>{t('text.refGlyph')}</label>
          <DraftInput id={`${id}-glyph`} className="glyph-input" style={fontStyle} value={preset.refGlyph} maxLength={4} lang="km" valid={validGlyph}
            onCommit={refGlyph => editPreset(preset.id, { refGlyph })} data-testid={`preset-glyph-${i}`} />
        </div>
        <LengthField label={t('text.refHeight')} value={preset.refHeight} min={MIN_HEIGHT} max={MAX_HEIGHT} step={1} testId={`preset-height-${i}`}
          onChange={v => { if (v !== null) editPreset(preset.id, { refHeight: v }); }} />
        <SelectField label={t('text.align')} value={preset.align} wide={false} onChange={align => editPreset(preset.id, { align })} testId={`preset-align-${i}`}
          options={[{ value: 'left', label: t('text.align.left') }, { value: 'center', label: t('text.align.center') }, { value: 'right', label: t('text.align.right') }]} />
        <LengthField label={t('text.lineGap')} value={preset.lineGap} min={0} max={MAX_LINE_GAP} step={1} testId={`preset-gap-${i}`}
          onChange={v => { if (v !== null) editPreset(preset.id, { lineGap: v }); }} />
      </div>
      <p className="ref-explain" data-testid={`preset-explain-${i}`}><Icon name="ruler" size={16} /><span>{t('text.refHint', { glyph: glyphOf(preset), h: L.show(preset.refHeight, 0) })}</span></p>
    </div>
  );
}

function PresetItem({ preset, i, count, open, onToggle }: { preset: TextPreset; i: number; count: number; open: boolean; onToggle: () => void }) {
  const { t } = useT();
  const L = useLength();
  const font = useStore(textStore, s => s.fonts.find(f => f.id === preset.fontId));
  const remove = async () => {
    const yes = await ask({ title: tr('text.preset.deleteTitle'), body: tr('text.preset.deleteBody', { name: preset.name }), action: tr('text.preset.deleteAction'), danger: true });
    if (yes) deletePreset(preset.id);
  };
  return (
    <li className="preset-item" data-testid={`preset-${i}`}>
      <div className="preset-head">
        <button type="button" className="preset-open" aria-expanded={open} aria-label={t('text.preset.edit', { name: preset.name })} onClick={onToggle} data-testid={`preset-edit-${i}`}>
          <b lang="km">{preset.name}</b>
          <small lang="km">{font?.label ?? t('text.preset.fontMissingShort')} · {glyphOf(preset)} = {L.show(preset.refHeight, 0)}</small>
        </button>
        <button type="button" className="icon-btn" disabled={i === 0} aria-label={t('text.preset.up', { name: preset.name })} title={t('text.preset.up', { name: preset.name })} onClick={() => movePreset(preset.id, -1)} data-testid={`preset-up-${i}`}><Icon name="up" size={16} /></button>
        <button type="button" className="icon-btn" disabled={i === count - 1} aria-label={t('text.preset.down', { name: preset.name })} title={t('text.preset.down', { name: preset.name })} onClick={() => movePreset(preset.id, 1)} data-testid={`preset-down-${i}`}><Icon name="down" size={16} /></button>
        <button type="button" className="icon-btn" disabled={count === 1} aria-label={t('text.preset.delete', { name: preset.name })} title={t('text.preset.delete', { name: preset.name })} onClick={() => void remove()} data-testid={`preset-delete-${i}`}><Icon name="trash" size={16} /></button>
      </div>
      {!font && <p className="notice bad" role="alert" data-testid={`preset-missing-${i}`}>{t('text.preset.fontMissing', { name: preset.name })}</p>}
      {open && <PresetForm preset={preset} i={i} />}
    </li>
  );
}

/** The styles a row can use: up to six, kept on this device. Folded away, since most jobs only choose between them. */
export function PresetManager() {
  const { t } = useT();
  const presets = useStore(batchStore, s => s.presets);
  const fonts = useStore(textStore, s => s.fonts);
  const missing = presets.filter(p => !fonts.some(f => f.id === p.fontId)).length;
  const [shown, setShown] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const body = useId();
  const add = () => { const id = addPreset(); if (id) setEditing(id); };
  return (
    <section className="presets" aria-label={t('text.presets')} data-testid="presets">
      <button type="button" className="presets-toggle" aria-expanded={shown} aria-controls={body} onClick={() => setShown(x => !x)} data-testid="presets-toggle">
        <Icon name="font" size={16} /><span className="grow">{t('text.presets')} ({presets.length}/{MAX_PRESETS})</span>
        {missing > 0 && <Icon name="warn" size={16} />}
        <Icon name={shown ? 'up' : 'down'} size={16} />
      </button>
      {shown && (
        <div id={body} className="presets-body">
          <ul className="preset-list">
            {presets.map((p, i) => (
              <PresetItem key={p.id} preset={p} i={i} count={presets.length} open={editing === p.id} onToggle={() => setEditing(x => (x === p.id ? null : p.id))} />
            ))}
          </ul>
          <button type="button" className="btn small" disabled={presets.length >= MAX_PRESETS} onClick={add} data-testid="preset-add"><Icon name="plus" size={16} />{t('text.preset.add')}</button>
          {presets.length >= MAX_PRESETS && <small className="hint">{t('text.preset.max', { max: MAX_PRESETS })}</small>}
        </div>
      )}
    </section>
  );
}
