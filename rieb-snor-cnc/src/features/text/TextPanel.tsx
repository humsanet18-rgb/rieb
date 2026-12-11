import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { LengthField, useLength } from '../../app/units';
import { useT, type Key } from '../../app/i18n';
import { Icon } from '../../components/icons';
import { Stat } from '../../components/ui';
import { useStore } from '../../stores/store';
import {
  addAllToProject, addRow, batchStage, batchStore, canAddAll, canConvert, convertAll, downloadAllSvg, downloadRowSvg, editRow, glyphOf, measureRatios,
  ratioKey, removeRow, typedViews, viewRow, type RowError, type RowResult, type RowView
} from './batch-store';
import { FontPicker, useFontStyle } from './FontPicker';
import { PresetManager } from './PresetManager';
import { MAX_CHARS, MAX_HEIGHT, MIN_HEIGHT, scanFonts, textStore } from './text-store';

type StepState = 'done' | 'current' | 'waiting';
/** Where a row list sits: the window opens over the Text tool, and each needs its own ids. */
type RowPlace = 'text' | 'tt';

function Step({ n, state, open, onToggle, needs, children, summary }: {
  n: number; state: StepState; open: boolean; onToggle: () => void; needs?: string; children: ReactNode; summary?: string;
}) {
  const { t } = useT();
  const body = useId();
  return (
    <li className={`step ${state}${open ? ' open' : ''}`} data-testid={`text-step-${n}`} data-state={state}>
      <button type="button" className="step-head" aria-expanded={open} aria-controls={body} disabled={state === 'waiting'} onClick={onToggle}>
        <span className="step-num" aria-hidden="true">{state === 'done' ? <Icon name="check" size={14} /> : n}</span>
        <span className="step-title">
          <b>{t(`text.step.${n}` as Key)}</b>
          <small>{state === 'waiting' && needs ? t('text.needs', { what: needs }) : state === 'done' && summary ? summary : t(`text.status.${state}`)}</small>
        </span>
        {state !== 'waiting' && <Icon name={open ? 'up' : 'down'} size={16} />}
      </button>
      {open && <div className="step-body" id={body}>{children}</div>}
    </li>
  );
}

const useErrorText = () => {
  const { t } = useT();
  return (e: RowError) => (e.code === 'missing' ? t('text.err.missing', { chars: e.detail }) : t(`text.err.${e.code}` as Key));
};

/** Why a row cannot be converted or added as it stands, if anything. */
function RowNotices({ v }: { v: RowView }) {
  const { t } = useT();
  const errorText = useErrorText();
  const ratio = useStore(batchStore, s => (v.font && v.preset ? s.ratios[ratioKey(v.font.id, glyphOf(v.preset))] : undefined));
  const typed = v.row.text.trim().length > 0;
  return (
    <>
      {v.problem === 'long' && <p className="notice bad">{t('text.tooLong', { max: MAX_CHARS })}</p>}
      {v.problem === 'preset' && <p className="notice bad" role="alert">{t('text.row.noStyle')}</p>}
      {v.problem === 'font' && v.preset && <p className="notice bad" role="alert" data-testid="row-font-missing">{t('text.preset.fontMissing', { name: v.preset.name })}</p>}
      {typed && !/[ក-៿᧠-᧿]/.test(v.row.text) && <p className="hint small" data-testid="row-english">{t('text.noKhmer')}</p>}
      {typeof ratio === 'string' && !v.error && <p className="notice bad">{t(`text.err.${ratio}` as Key)}</p>}
      {v.error && <p className="notice bad" role="alert" data-testid="text-error">{errorText(v.error)}</p>}
    </>
  );
}

function RowEditor({ v, i, last, focus, onFocused, onNext, prefix }: { v: RowView; i: number; last: boolean; focus: boolean; onFocused: () => void; onNext: () => void; prefix: RowPlace }) {
  const { t } = useT();
  const presets = useStore(batchStore, s => s.presets);
  const fonts = useStore(textStore, s => s.fonts);
  const fontStyle = useFontStyle(v.font);
  const box = useRef<HTMLTextAreaElement>(null);
  const { row } = v;
  const hint = useId();
  const boxId = `${prefix}-${row.id}`;
  useEffect(() => { if (focus) { box.current?.focus(); onFocused(); } }, [focus, onFocused]);
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // A Khmer keyboard may still be composing; that Enter belongs to it.
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    // A blank last row is already the next row to type in.
    if (!last || row.text.trim()) onNext();
  };
  return (
    <li className="text-row" data-testid={`${prefix}-row-${i}`}>
      <div className="text-row-head">
        <label htmlFor={boxId}>{t('text.row', { n: i + 1 })}</label>
        <small id={hint} className={row.text.length > MAX_CHARS ? 'field-error' : 'hint'}>{t('text.chars', { n: row.text.length, max: MAX_CHARS })}</small>
      </div>
      <textarea id={boxId} ref={box} className="khmer-input" style={fontStyle} rows={Math.max(1, row.text.split('\n').length)} value={row.text} maxLength={MAX_CHARS + 50} lang="km" spellCheck={false}
        aria-invalid={v.problem === 'long'} aria-describedby={hint} onChange={e => editRow(row.id, { text: e.target.value })} onKeyDown={onKeyDown}
        data-autofocus={i === 0 && prefix === 'text' ? true : undefined} data-testid={`${prefix}-input-${i}`} />
      <div className="text-row-tools">
        <select value={v.preset ? row.presetId : ''} aria-label={t('text.row.style', { n: i + 1 })} onChange={e => editRow(row.id, { presetId: e.target.value })} data-testid={`${prefix}-preset-${i}`}>
          {!v.preset && <option value="" disabled>{t('text.row.pickStyle')}</option>}
          {presets.map(p => <option key={p.id} value={p.id}>{fonts.some(f => f.id === p.fontId) ? p.name : `⚠ ${p.name}`}</option>)}
        </select>
        <button type="button" className="icon-btn" aria-label={t('text.row.delete', { n: i + 1 })} title={t('text.row.delete', { n: i + 1 })} onClick={() => removeRow(row.id)} data-testid={`${prefix}-row-delete-${i}`}><Icon name="trash" size={16} /></button>
      </div>
      {v.preset && <RowFontSize v={v} i={i} prefix={prefix} />}
      <RowNotices v={v} />
    </li>
  );
}

/** The row's font and size, changed for this row alone; its style is left as it was saved. */
function RowFontSize({ v, i, prefix }: { v: RowView; i: number; prefix: RowPlace }) {
  const { t } = useT();
  const style = useStore(batchStore, s => s.presets.find(p => p.id === v.row.presetId));
  const { row } = v, preset = v.preset!;
  const id = useId();
  const own = !!style && (style.fontId !== preset.fontId || style.refHeight !== preset.refHeight);
  return (
    <>
      <div className="field-grid">
        <div className="field">
          <label htmlFor={id}>{t('text.font')}</label>
          <FontPicker id={id} testId={`${prefix}-row-font-${i}`} compact value={preset.fontId} missing={t('text.preset.fontMissingShort')} onChange={fontId => editRow(row.id, { fontId })} />
        </div>
        <LengthField label={t('text.row.height', { glyph: glyphOf(preset) })} value={preset.refHeight} min={MIN_HEIGHT} max={MAX_HEIGHT} step={1} testId={`${prefix}-row-height-${i}`}
          onChange={h => { if (h !== null) editRow(row.id, { refHeight: h }); }} />
      </div>
      {own && (
        <p className="hint text-row-own">{t('text.row.own')}{' '}
          <button type="button" className="link" onClick={() => editRow(row.id, { presetId: row.presetId })} data-testid={`${prefix}-row-reset-${i}`}>{t('text.row.useStyle', { name: style.name })}</button>
        </p>
      )}
    </>
  );
}

function ResultDetails({ r, glyph, i }: { r: RowResult; glyph: string; i: number }) {
  const { t } = useT();
  const L = useLength();
  const { summary, render } = r;
  const res = render.pxPerMm ? (1 / render.pxPerMm).toFixed(2) : '';
  return (
    <>
      <small className="hint">{render.pxPerMm ? t('text.converted', { n: render.rings.length, res }) : t('text.convertedExact', { n: render.rings.length })}</small>
      <dl className="stats" data-testid={`text-stats-${i}`}>
        <Stat label={t('text.stat.pieces')} value={summary.pieces} testId={`text-pieces-${i}`} />
        <Stat label={t('text.stat.holes')} value={summary.holes} />
        <Stat label={t('text.stat.contours')} value={summary.contours} />
        <Stat label={t('text.stat.points')} value={summary.points.toLocaleString()} />
        <Stat label={t('text.stat.size')} value={`${L.fmt(summary.width)} × ${L.show(summary.height)}`} testId={`text-size-${i}`} />
        <Stat label={t('text.stat.ref', { glyph })} value={L.show(render.refMeasured)} testId={`text-ref-${i}`} />
        <Stat label={t('text.stat.smallest')} value={L.show(summary.smallest)} />
      </dl>
      {render.pxPerMm > 0 && render.pxPerMm < 4 && <p className="notice warn">{t('text.reduced', { res })}</p>}
      <ul className="notices" data-testid={`text-checks-${i}`}>
        {summary.checks.length ? summary.checks.map(c => (
          <li key={c.code} className={'notice ' + (c.severity === 'error' ? 'bad' : c.severity === 'warning' ? 'warn' : 'info')}>
            {t(`text.check.${c.code}` as Key, { n: c.count, detail: c.detail ?? '' })}
          </li>
        )) : <li className="notice ok">{t('text.check.ok')}</li>}
      </ul>
    </>
  );
}

function ReviewRow({ v, i }: { v: RowView; i: number }) {
  const { t } = useT();
  const L = useLength();
  const fontStyle = useFontStyle(v.font);
  const { preset, result } = v;
  return (
    <li className="review-row" data-testid={`text-review-${i}`} data-ok={!!result}>
      <div className="review-head">
        <span className="review-title">
          <b lang="km" style={fontStyle}>{v.row.text.replace(/\s+/g, ' ').trim()}</b>
          <small lang="km">{t('text.row', { n: i + 1 })}{preset ? ` · ${preset.name} · ${v.font?.label ?? t('text.preset.fontMissingShort')} · ${glyphOf(preset)} = ${L.show(preset.refHeight, 0)}` : ''}</small>
        </span>
        {result && (
          <button type="button" className="icon-btn" aria-label={t('text.svg.row', { n: i + 1 })} title={t('text.svg.row', { n: i + 1 })} onClick={() => downloadRowSvg(v.row.id)} data-testid={`text-row-svg-${i}`}>
            <Icon name="download" size={16} />
          </button>
        )}
      </div>
      {result && preset ? <ResultDetails r={result} glyph={glyphOf(preset)} i={i} /> : !v.problem && !v.error && <p className="notice warn">{t('text.row.notConverted')}</p>}
      {!result && <RowNotices v={v} />}
    </li>
  );
}

export function ConvertProgress() {
  const { t } = useT();
  const busy = useStore(batchStore, s => s.busy)!;
  const inner = busy.stage === 'build' ? 0.9 : busy.done / Math.max(1, busy.lines) * 0.9;
  const percent = Math.round((busy.n - 1 + inner) / busy.total * 100);
  return (
    <div className="running" role="status">
      <div className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}><i style={{ width: `${Math.max(4, percent)}%` }} /></div>
      <p className="progress-note"><b data-testid="text-progress">{t('text.progress', { n: busy.n, total: busy.total })}</b>
        {' · '}{busy.stage === 'build' ? t('text.building') : t('text.converting', { n: Math.min(busy.done + 1, busy.lines), total: busy.lines })}</p>
    </div>
  );
}

/** The rows to type in, with Enter moving down them. */
export function RowList({ prefix }: { prefix: RowPlace }) {
  const { t } = useT();
  const s = useStore(batchStore, x => x);
  const fonts = useStore(textStore, x => x.fonts);
  const [focusRow, setFocusRow] = useState<string | null>(null);
  const clearFocus = useCallback(() => setFocusRow(null), []);
  const moveOn = (i: number) => {
    const next = s.rows[i + 1];
    setFocusRow(next ? next.id : addRow());
  };
  return (
    <>
      <ul className="text-rows">
        {s.rows.map(row => viewRow(row, s, fonts)).map((v, i) => (
          <RowEditor key={v.row.id} v={v} i={i} last={i === s.rows.length - 1} focus={focusRow === v.row.id} onFocused={clearFocus} onNext={() => moveOn(i)} prefix={prefix} />
        ))}
      </ul>
      <button type="button" className="btn block" onClick={() => setFocusRow(addRow())} data-testid={`${prefix}-add-row`}><Icon name="plus" size={16} />{t('text.row.add')}</button>
      <small className="hint">{t('text.row.hint')}</small>
    </>
  );
}

/** Rows → Convert all → Review and add. The stage beside it shows all the rows as they are typed, then their outlines. */
export function TextPanel() {
  const { t } = useT();
  const s = useStore(batchStore, x => x);
  const fonts = useStore(textStore, x => x.fonts);
  useEffect(scanFonts, []);
  useEffect(() => { void measureRatios(); }, [s.rows, s.presets, fonts]);

  const views = typedViews(s, fonts);
  const stage = batchStage(views);
  const done = views.filter(v => v.result).length;
  const convertible = views.some(canConvert);
  const addable = canAddAll(views) && !s.busy;

  const stateOf = (n: 1 | 2 | 3): StepState => {
    if (n === 1) return views.length ? 'done' : 'current';
    if (n === 2) return !views.length ? 'waiting' : stage === 'review' ? 'done' : 'current';
    return stage === 'review' ? 'current' : 'waiting';
  };
  // Each stage opens the steps it needs, until the operator opens or folds one. The steps stay in place while
  // typing, so a change that moves the stage never takes the text box away.
  const [manual, setManual] = useState<Record<number, boolean>>({});
  useEffect(() => setManual({}), [stage]);
  const isOpen = (n: 1 | 2 | 3) => manual[n] ?? (stage === 'review' ? n === 3 : n !== 3);
  const toggle = (n: 1 | 2 | 3) => setManual(m => ({ ...m, [n]: !isOpen(n) }));

  return (
    <div className="text-flow">
      <ol className="steps" aria-label={t('text.steps')}>
        <Step n={1} state={stateOf(1)} open={isOpen(1)} onToggle={() => toggle(1)} summary={t('text.rowsTyped', { n: views.length })}>
          <RowList prefix="text" />
          <PresetManager />
        </Step>

        <Step n={2} state={stateOf(2)} open={isOpen(2)} onToggle={() => toggle(2)} needs={t('text.step.1')} summary={t('text.converted.count', { n: done, total: views.length })}>
          <p className="hint">{t('text.convertAll.hint')}</p>
          {s.busy ? <ConvertProgress /> : (
            <button type="button" className="btn primary block" onClick={() => void convertAll()} disabled={!convertible} data-testid="text-convert-all">
              <Icon name="path" size={16} />{t('text.convertAll')}
            </button>
          )}
        </Step>

        <Step n={3} state={stateOf(3)} open={isOpen(3)} onToggle={() => toggle(3)} needs={t('text.step.2')}>
          <p className="hint">{t('text.validate.hint')}</p>
          <ul className="review-rows" data-testid="text-review">
            {views.map(v => <ReviewRow key={v.row.id} v={v} i={s.rows.indexOf(v.row)} />)}
          </ul>
          {!canAddAll(views) && <p className="notice bad" role="alert" data-testid="text-add-blocked">{t('text.addAll.blocked')}</p>}
          <button type="button" className="btn primary block" onClick={addAllToProject} disabled={!addable} data-testid="text-add-all"><Icon name="send" size={16} />{t('text.addAll')}</button>
          <button type="button" className="btn block" onClick={downloadAllSvg} disabled={!views.every(v => v.result)} data-testid="text-svg-all"><Icon name="download" size={16} />{t('text.svg.all')}</button>
          <p className="hint">{t('text.export.hint')}</p>
        </Step>
      </ol>
    </div>
  );
}
