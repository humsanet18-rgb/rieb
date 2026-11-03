import { useEffect, useRef, type ReactNode } from 'react';
import { generate } from '../../app/actions';
import { useT, type Key } from '../../app/i18n';
import { Icon, type IconName } from '../../components/icons';
import { Check, NumberField, SelectField } from '../../components/ui';
import { findTop } from '../../engines/vector-engine/document';
import { projectStore } from '../../stores/project-store';
import { useStore } from '../../stores/store';
import { go, openModal, uiStore } from '../../stores/ui-store';
import { ClampPanel, setSettings, SheetPanel } from '../nesting/SheetPanel';
import { canOutline } from '../text/outline-fonts';
import { addFontFile, editText, fontOf, inputKey, MAX_CHARS, MAX_HEIGHT, MAX_TRACKING, MIN_HEIGHT, MIN_TRACKING, scanFonts, textProblems, textStore } from '../text/text-store';
import { currentDoc, docOf, sendToProduction } from './actions';
import { command, isEnabled } from './commands';
import { designStore } from './design-store';
import { useCommandStates } from './MenuBar';
import { cancelTextEdit, convertToCurves, refreshPreview, textTool, type TextField } from './text-tool';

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

/** A titled block of the properties panel. `flash` briefly marks it when a toolbox button jumped here. */
export function Section({ title, icon, children, testId, flash }: { title: string; icon: IconName; children: ReactNode; testId?: string; flash?: number }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!flash || !ref.current) return;
    ref.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    ref.current.classList.remove('flash-section');
    void ref.current.offsetWidth;
    ref.current.classList.add('flash-section');
  }, [flash]);
  return (
    <section ref={ref} className="props-section" data-testid={testId}>
      <h3 className="props-section-head"><Icon name={icon} size={15} />{title}</h3>
      {children}
    </section>
  );
}

const FIELD_ID: Record<TextField, string> = { text: 'tt-text', font: 'tt-font', glyph: 'tt-glyph', height: 'tt-height', align: 'tt-align-center', spacing: 'tt-linegap' };

/**
 * The Text tool's panel: everything a normal Khmer lettering job needs, in order, with the result live on the canvas.
 * Type → font → reference letter and height → Convert to curves. Letter spacing and joining are under Advanced.
 */
export function TextToolPanel() {
  const { t } = useT();
  const s = useStore(textStore, x => x);
  const tool = useStore(textTool, x => x);
  const fontInput = useRef<HTMLInputElement>(null);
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
  const groups = (['bundled', 'system', 'file'] as const).map(src => ({ src, list: s.fonts.filter(f => f.source === src) })).filter(g => g.list.length);
  const err = tool.error ?? (s.error && s.error.startsWith('font') ? s.error : null);
  const editing = tool.editing && findTop(currentDoc(), tool.editing) ? tool.editing : null;

  return (
    <div className="props-body tt-panel" data-testid="text-tool-panel">
      <p className="hint">{t(editing ? 'tt.editingHint' : 'tt.panelHint')}</p>
      <div className="field wide">
        <label htmlFor="tt-text">{t('tt.text')}</label>
        <textarea id="tt-text" className="khmer-input tt-input" rows={3} value={s.text} maxLength={MAX_CHARS + 50} lang="km" spellCheck={false} data-testid="tt-text"
          placeholder="សួស្តី" aria-invalid={problems.text === 'long'} onChange={e => editText({ text: e.target.value })}
          onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void convertToCurves(); } }} />
        <small className={s.text.length > MAX_CHARS ? 'field-error' : 'hint'}>{t('text.chars', { n: s.text.length, max: MAX_CHARS })} · {t('tt.newLine')}</small>
      </div>
      <div className="field wide">
        <label htmlFor="tt-font">{t('tt.font')}</label>
        <div className="tt-row">
          <select id="tt-font" value={s.fontId} onChange={e => editText({ fontId: e.target.value })} data-testid="tt-font">
            {groups.map(g => (
              <optgroup key={g.src} label={t(`text.font.${g.src}` as Key)}>
                {g.list.map(f => <option key={f.id} value={f.id}>{f.label}</option>)}
              </optgroup>
            ))}
          </select>
          <button type="button" className="icon-btn" title={t('text.font.upload')} aria-label={t('text.font.upload')} onClick={() => fontInput.current?.click()} data-testid="tt-font-upload">
            <Icon name="upload" size={18} />
          </button>
          <input ref={fontInput} type="file" accept=".ttf,.otf,.woff,.woff2" hidden data-testid="tt-font-input"
            onChange={e => { const f = e.target.files?.[0]; if (f) void addFontFile(f); e.target.value = ''; }} />
        </div>
        <small className={'tt-method ' + (exact ? 'ok' : 'warn')} data-testid="tt-method">
          <Icon name={exact ? 'ok' : 'info'} size={14} />{t(exact ? 'tt.method.exact' : 'tt.method.traced')}
        </small>
      </div>
      <div className="field-grid">
        <div className="field">
          <label htmlFor="tt-glyph">{t('tt.refGlyph')}</label>
          <input id="tt-glyph" type="text" className="glyph-input" value={s.refGlyph} maxLength={4} lang="km" aria-invalid={problems.settings === 'glyph'}
            onChange={e => editText({ refGlyph: e.target.value })} data-testid="tt-glyph" />
        </div>
        <NumberField label={t('tt.height')} value={s.refHeight} min={MIN_HEIGHT} max={MAX_HEIGHT} step={1} testId="tt-height"
          onChange={v => { if (v !== null) editText({ refHeight: v }); }} />
      </div>
      <p className="ref-explain"><Icon name="ruler" size={16} /><span>{t('text.refHint', { glyph: s.refGlyph.trim() || 'ក', h: s.refHeight })}</span></p>
      <div className="field wide">
        <span className="label-row"><span id="tt-align-label">{t('tt.align')}</span></span>
        <div className="segmented tt-row" role="radiogroup" aria-labelledby="tt-align-label">
          {(['left', 'center', 'right'] as const).map(a => (
            <label key={a} className={s.align === a ? 'on' : ''}>
              <input type="radio" name="tt-align" checked={s.align === a} onChange={() => editText({ align: a })} data-testid={`tt-align-${a}`} />
              <Icon name={a === 'left' ? 'alignLeft' : a === 'right' ? 'alignRight' : 'alignCenter'} size={16} /><span className="sr">{t(`text.align.${a}`)}</span>
            </label>
          ))}
        </div>
      </div>
      <NumberField label={t('tt.lineGap')} value={s.lineGap} min={0} max={1000} step={1} testId="tt-linegap" onChange={v => { if (v !== null) editText({ lineGap: v }); }} />

      {r && (
        <dl className="stats tt-stats" data-testid="tt-stats">
          <div><dt>{t('tt.stat.size')}</dt><dd data-testid="tt-size">{r.width.toFixed(1)} × {r.height.toFixed(1)} mm</dd></div>
          <div><dt>{t('tt.stat.ref', { glyph: s.refGlyph.trim() })}</dt><dd data-testid="tt-ref">{r.refMeasured.toFixed(2)} mm</dd></div>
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
          <NumberField label={t('tt.tracking')} value={s.tracking} min={MIN_TRACKING} max={MAX_TRACKING} step={1} testId="tt-tracking" disabled={!exact}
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
    </div>
  );
}

/** Curve operations on what is selected. */
export function CurvesSection({ flash }: { flash?: number }) {
  const { t } = useT();
  return (
    <Section title={t('tb.cat.vector')} icon="curves" testId="props-curves" flash={flash}>
      <div className="btn-row">
        <CmdButton id="vector.join" /><CmdButton id="vector.separate" /><CmdButton id="vector.clean" />
        <CmdButton id="edit.duplicate" /><CmdButton id="edit.delete" />
      </div>
      <p className="hint small">{t('design.join.hint')}</p>
    </Section>
  );
}

export function AlignSection({ flash }: { flash?: number }) {
  const { t } = useT();
  const ids = ['arrange.alignLeft', 'arrange.alignCenter', 'arrange.alignRight', 'arrange.alignTop', 'arrange.alignMiddle', 'arrange.alignBottom', 'arrange.distributeH', 'arrange.distributeV'];
  useCommandStates(ids);
  return (
    <Section title={t('design.cmd.alignPanel')} icon="alignCenter" testId="props-align" flash={flash}>
      <div className="icon-row" role="group" aria-label={t('design.cmd.alignPanel')}>
        {ids.map(id => {
          const c = command(id)!;
          return (
            <button key={id} type="button" className="tb-btn" disabled={!isEnabled(c)} onClick={c.run} title={t(c.label)} aria-label={t(c.label)} data-testid={`prop-${id}`}>
              <Icon name={c.icon!} />
            </button>
          );
        })}
      </div>
      <div className="btn-row"><CmdButton id="arrange.centerPage" /><CmdButton id="layout.arrange" /></div>
    </Section>
  );
}

/** What the selection becomes: an SVG file, or pieces for nesting. */
export function OutputSection() {
  const { t } = useT();
  return (
    <Section title={t('tt.output')} icon="send" testId="props-output">
      <div className="btn-row">
        <CmdButton id="file.exportSvg" testId="prop-export-svg" label="tt.exportSvg" />
        <CmdButton id="cnc.send" primary testId="design-prop-send" label="tt.addToNesting" />
      </div>
    </Section>
  );
}

/** Sends the page (or selection) to production and nests it, then shows the result. */
export async function sendAndNest(): Promise<void> {
  if (!sendToProduction()) return;
  go('nest');
  await generate();
}

/** Foam sheet, gaps and arrangement for nesting, without leaving the Design workspace. Clamps and search time are under Advanced. */
export function NestingPanel() {
  const { t } = useT();
  const s = useStore(projectStore, st => st.project.settings);
  const designs = useStore(projectStore, st => st.project.designs.length);
  const items = useStore(projectStore, st => docOf(st.project).layers.reduce((n, l) => n + l.items.length, 0));
  const job = useStore(uiStore, st => st.job);
  return (
    <div className="props-body" data-testid="nesting-panel">
      <p className="hint">{t('dn.hint')}</p>
      <Section title={t('card.sheet')} icon="ruler"><SheetPanel /></Section>
      <Section title={t('card.arrange')} icon="nest">
        <div className="fields">
          <NumberField label={t('nest.gap')} value={s.gap} min={0} max={200} testId="dn-gap" tip={t('tip.gap')} onChange={v => { if (v !== null) setSettings(x => ({ ...x, gap: v })); }} />
          <SelectField label={t('nest.arrange')} value={s.mode === 'auto' ? s.arrange : 'free'} testId="dn-arrange"
            onChange={a => setSettings(x => ({ ...x, mode: 'auto', arrange: a, cut: a === 'rows' ? { ...x.cut, order: 'rows' } : x.cut }))}
            options={[{ value: 'free', label: t('nest.arrange.free') }, { value: 'rows', label: t('nest.arrange.rows') }]} />
          {s.arrange === 'rows' && <NumberField label={t('nest.tolerance')} value={s.rows.tolerance} min={0} max={1000} testId="dn-tolerance" tip={t('tip.tolerance')}
            onChange={v => { if (v !== null) setSettings(x => ({ ...x, rows: { ...x.rows, tolerance: v } })); }} />}
        </div>
        {s.mode !== 'auto' && <p className="hint small">{t('dn.modeNote', { mode: t(`nest.mode.${s.mode}`) })}</p>}
      </Section>
      <details className="advanced">
        <summary>{t('tt.advanced')}</summary>
        <div className="advanced-body">
          <p className="hint">{t('tip.corners')}</p>
          <ClampPanel />
          <button type="button" className="link" onClick={() => openModal('nest')} data-testid="dn-open-window">{t('dn.openWindow')}</button>
        </div>
      </details>
      <div className="props-actions">
        <button type="button" className="btn primary block" disabled={!!job || (!items && !designs)} onClick={() => void (items ? sendAndNest() : (go('nest'), generate()))} data-testid="dn-nest">
          <Icon name="nest" size={16} />{t(items ? 'dn.sendNest' : 'dn.nest')}
        </button>
        <button type="button" className="btn block" onClick={() => designStore.patch({ panel: null })} data-testid="dn-close">{t('dn.close')}</button>
      </div>
    </div>
  );
}
