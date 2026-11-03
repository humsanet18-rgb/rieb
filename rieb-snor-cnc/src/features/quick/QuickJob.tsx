import { useEffect, useMemo, useRef } from 'react';
import { cancelJob, canExportMachineFiles, downloadSvg, downloadTap, downloadZip, generate } from '../../app/actions';
import { useT, validationText, type Key } from '../../app/i18n';
import { Icon } from '../../components/icons';
import { Check, NumberField } from '../../components/ui';
import { pathData } from '../../engines/vector-engine/path';
import { hasBlocking } from '../../engines/toolpath-engine/validate';
import { activeLayout, activeProfile, commit, projectStore } from '../../stores/project-store';
import { useStore } from '../../stores/store';
import { go, openModal, uiStore } from '../../stores/ui-store';
import { useIssues } from '../cutting-path/ReviewPanel';
import { refreshPreview, textTool } from '../design/text-tool';
import { readiness } from '../machine-settings/calibration';
import { layoutStats } from '../nesting/model';
import { layoutOutdated } from '../nesting/NestPanel';
import { setSettings } from '../nesting/SheetPanel';
import { SheetPreview } from '../preview/SheetPreview';
import { setDesign } from '../svg-import/DesignsPanel';
import { canOutline } from '../text/outline-fonts';
import { addFontFile, editText, fontOf, inputKey, MAX_CHARS, MAX_HEIGHT, MIN_HEIGHT, scanFonts, textProblems, textStore } from '../text/text-store';
import { goStep, QUICK_STEPS, quickStore, textIsSent, type QuickStep } from './quick-store';

/** The three steps across the top; each shows whether it is done. */
function Steps({ step, done }: { step: QuickStep; done: Record<QuickStep, boolean> }) {
  const { t } = useT();
  return (
    <ol className="quick-steps" aria-label={t('quick.steps')}>
      {QUICK_STEPS.map((s, i) => (
        <li key={s} className={(s === step ? 'on ' : '') + (done[s] ? 'done' : '')}>
          <button type="button" onClick={() => void goStep(s)} aria-current={s === step ? 'step' : undefined} data-testid={`quick-step-${s}`}>
            <span className="qs-num">{done[s] && s !== step ? <Icon name="check" size={14} /> : i + 1}</span>
            <span className="qs-name">{t(`quick.step.${s}` as Key)}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}

/* ---------- step 1: the text ---------- */

function TextStep() {
  const { t } = useT();
  const s = useStore(textStore, x => x);
  const tool = useStore(textTool, x => x);
  const designs = useStore(projectStore, st => st.project.designs);
  const fontInput = useRef<HTMLInputElement>(null);
  const key = inputKey(s), font = fontOf(s), problems = textProblems(s);
  useEffect(scanFonts, []);
  useEffect(() => {
    const id = setTimeout(() => void refreshPreview(), 120);
    return () => clearTimeout(id);
  }, [key, s.fonts]);
  const groups = (['bundled', 'system', 'file'] as const).map(src => ({ src, list: s.fonts.filter(f => f.source === src) })).filter(g => g.list.length);
  const err = tool.error;
  return (
    <>
      <div className="field wide">
        <label htmlFor="q-text">{t('quick.text')}</label>
        <textarea id="q-text" className="khmer-input quick-input" rows={3} value={s.text} maxLength={MAX_CHARS + 50} lang="km" spellCheck={false}
          placeholder="សួស្តី" onChange={e => editText({ text: e.target.value })} data-testid="q-text" />
        <small className="hint">{t('quick.textHint')}</small>
      </div>
      <div className="field-grid">
        <NumberField label={t('quick.height', { glyph: s.refGlyph.trim() || 'ក' })} value={s.refHeight} min={MIN_HEIGHT} max={MAX_HEIGHT} step={5} testId="q-height"
          onChange={v => { if (v !== null) editText({ refHeight: v }); }} />
        <div className="field">
          <span className="label-row"><span id="q-align">{t('tt.align')}</span></span>
          <div className="segmented" role="radiogroup" aria-labelledby="q-align">
            {(['left', 'center', 'right'] as const).map(a => (
              <label key={a} className={s.align === a ? 'on' : ''} title={t(`text.align.${a}`)}>
                <input type="radio" name="q-align" checked={s.align === a} onChange={() => editText({ align: a })} data-testid={`q-align-${a}`} />
                <Icon name={a === 'left' ? 'alignLeft' : a === 'right' ? 'alignRight' : 'alignCenter'} size={16} /><span className="sr">{t(`text.align.${a}`)}</span>
              </label>
            ))}
          </div>
        </div>
      </div>
      <div className="field wide">
        <label htmlFor="q-font">{t('tt.font')}</label>
        <div className="tt-row">
          <select id="q-font" value={s.fontId} onChange={e => editText({ fontId: e.target.value })} data-testid="q-font">
            {groups.map(g => (
              <optgroup key={g.src} label={t(`text.font.${g.src}` as Key)}>
                {g.list.map(f => <option key={f.id} value={f.id}>{f.label}</option>)}
              </optgroup>
            ))}
          </select>
          <button type="button" className="icon-btn" title={t('text.font.upload')} aria-label={t('text.font.upload')} onClick={() => fontInput.current?.click()}>
            <Icon name="upload" size={18} />
          </button>
          <input ref={fontInput} type="file" accept=".ttf,.otf,.woff,.woff2" hidden onChange={e => { const f = e.target.files?.[0]; if (f) void addFontFile(f); e.target.value = ''; }} />
        </div>
        {font && !canOutline(font) && <small className="tt-method warn"><Icon name="info" size={14} />{t('tt.method.traced')}</small>}
      </div>
      {problems.settings === 'height' && <p className="notice bad">{t('text.heightRange', { min: MIN_HEIGHT, max: MAX_HEIGHT })}</p>}
      {problems.text === 'long' && <p className="notice bad">{t('text.tooLong', { max: MAX_CHARS })}</p>}
      {err && <p className="notice bad" role="alert" data-testid="q-error">{err === 'missing' ? t('tt.err.missing', { chars: tool.detail }) : t(`text.err.${err}` as Key)}</p>}
      <div className="quick-or">
        <span>{t('quick.or')}</span>
        <button type="button" className="btn" onClick={() => openModal('import')} data-testid="q-import"><Icon name="upload" size={16} />{t('quick.importSvg')}</button>
      </div>
      {designs.length > 0 && (
        <p className="hint" data-testid="q-designs">{t('quick.designsReady', { n: designs.length })}</p>
      )}
    </>
  );
}

/** The text at its real size, with its width and height, as the operator types. */
function TextView() {
  const { t } = useT();
  const tool = useStore(textTool, x => x);
  const s = useStore(textStore, x => x);
  const key = inputKey(s);
  const r = tool.preview?.key === key ? tool.preview.result : null;
  const d = useMemo(() => r?.glyphs.map(g => pathData(g.subpaths)).join('') ?? '', [r]);
  if (!s.text.trim()) return <div className="quick-empty"><Icon name="text" size={40} /><p>{t('quick.typeFirst')}</p></div>;
  if (!r) return <div className="quick-empty"><p>{t(tool.status === 'traced' ? 'tt.stage.traced' : 'tt.stage.loading')}</p></div>;
  const pad = Math.max(r.width, r.height) * 0.08;
  return (
    <figure className="quick-figure">
      <svg viewBox={`${-pad} ${-pad} ${r.width + pad * 2} ${r.height + pad * 2}`} role="img" aria-label={s.text} data-testid="q-preview">
        <path className="q-glyphs" d={d} fillRule="nonzero" />
      </svg>
      <figcaption>
        <span data-testid="q-size"><b>{r.width.toFixed(1)}</b> × <b>{r.height.toFixed(1)}</b> mm</span>
        <span className="muted">{t('tt.stat.ref', { glyph: s.refGlyph.trim() })}: {r.refMeasured.toFixed(1)} mm</span>
      </figcaption>
    </figure>
  );
}

/* ---------- step 2: on the foam ---------- */

function NestStep() {
  const { t } = useT();
  const settings = useStore(projectStore, s => s.project.settings);
  const designs = useStore(projectStore, s => s.project.designs);
  const job = useStore(uiStore, s => s.job);
  const stale = useStore(projectStore, s => layoutOutdated(s.project, activeLayout(s.project)));
  const hasLayout = useStore(projectStore, s => !!activeLayout(s.project));
  return (
    <>
      <div className="field-grid">
        <NumberField label={t('quick.sheetW')} value={settings.sheetW} min={50} max={10000} step={10} testId="q-sheet-w" onChange={v => { if (v !== null) setSettings(x => ({ ...x, sheetW: v })); }} />
        <NumberField label={t('quick.sheetH')} value={settings.sheetH} min={50} max={10000} step={10} testId="q-sheet-h" onChange={v => { if (v !== null) setSettings(x => ({ ...x, sheetH: v })); }} />
      </div>
      <NumberField label={t('nest.gap')} value={settings.gap} min={0} max={200} testId="q-gap" onChange={v => { if (v !== null) setSettings(x => ({ ...x, gap: v })); }} />
      <div className="field wide">
        <span className="label-row"><span id="q-arr">{t('nest.arrange')}</span></span>
        <div className="segmented" role="radiogroup" aria-labelledby="q-arr">
          {(['free', 'rows'] as const).map(a => (
            <label key={a} className={(settings.mode === 'auto' ? settings.arrange : 'free') === a ? 'on' : ''}>
              <input type="radio" name="q-arr" checked={(settings.mode === 'auto' ? settings.arrange : 'free') === a} data-testid={`q-arrange-${a}`}
                onChange={() => setSettings(x => ({ ...x, mode: 'auto', arrange: a, cut: a === 'rows' ? { ...x.cut, order: 'rows' } : x.cut }))} />
              {t(`nest.arrange.${a}`)}
            </label>
          ))}
        </div>
      </div>
      <div className="field wide">
        <span className="label-row"><span>{t('quick.copies')}</span></span>
        <ul className="quick-designs" data-testid="q-design-list">
          {designs.map((d, i) => (
            <li key={d.id}>
              <span className="q-name" title={d.name}>{d.name}</span>
              <span className="qty" role="group" aria-label={t('designs.qty')}>
                <button type="button" className="icon-btn" aria-label={t('designs.less')} disabled={d.qty <= 1} onClick={() => setDesign(d.id, x => ({ ...x, qty: x.qty - 1 }))}><Icon name="minus" size={16} /></button>
                <b data-testid={`q-qty-${i}`}>{d.qty}</b>
                <button type="button" className="icon-btn" aria-label={t('designs.more')} disabled={d.qty >= 999} onClick={() => setDesign(d.id, x => ({ ...x, qty: x.qty + 1 }))} data-testid={`q-more-${i}`}><Icon name="plus" size={16} /></button>
              </span>
            </li>
          ))}
        </ul>
      </div>
      {job?.kind === 'nest' ? (
        <div className="running" role="status">
          <div className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(job.progress * 100)}><i style={{ width: `${Math.max(5, Math.round(job.progress * 100))}%` }} /></div>
          <p className="progress-note">{t('quick.nesting')} <button type="button" className="link" onClick={cancelJob}>{t('quick.stop')}</button></p>
        </div>
      ) : (
        <button type="button" className={'btn block' + (stale || !hasLayout ? ' primary' : '')} onClick={() => void generate()} disabled={!designs.length} data-testid="q-nest">
          <Icon name="nest" size={16} />{t(hasLayout ? 'quick.nestAgain' : 'quick.nest')}
        </button>
      )}
      {stale && hasLayout && !job && <p className="notice warn" data-testid="q-stale">{t('quick.stale')}</p>}
    </>
  );
}

/** One sheet as it will be cut, with the arrows to page through sheets. */
function SheetView({ withPath }: { withPath?: boolean }) {
  const { t } = useT();
  const project = useStore(projectStore, s => s.project);
  const sheet = useStore(uiStore, s => s.sheet);
  const paths = useStore(uiStore, s => s.toolpaths);
  const issues = useIssues();
  const layout = activeLayout(project);
  if (!layout || !layout.sheets.length) return <div className="quick-empty"><Icon name="nest" size={40} /><p>{t('quick.noLayout')}</p></div>;
  const n = layout.sheets.length, i = Math.min(sheet, n - 1), st = layoutStats(layout, project.designs);
  return (
    <figure className="quick-figure sheet">
      <SheetPreview layout={layout} designs={project.designs} sheet={i} stroke={withPath ? paths?.sheets[i]?.stroke : null} issues={withPath ? issues : undefined}
        label={t('path.sheet', { n: i + 1 })} testId="q-sheet" />
      <figcaption>
        {n > 1 && (
          <span className="q-pager">
            <button type="button" className="icon-btn" disabled={i === 0} aria-label={t('quick.prevSheet')} onClick={() => uiStore.patch({ sheet: i - 1 })}><Icon name="left" size={16} /></button>
            {t('path.sheet', { n: i + 1 })} / {n}
            <button type="button" className="icon-btn" disabled={i >= n - 1} aria-label={t('quick.nextSheet')} onClick={() => uiStore.patch({ sheet: i + 1 })}><Icon name="right" size={16} /></button>
          </span>
        )}
        <span data-testid="q-stats">{t('quick.stats', { sheets: n, pieces: st.pieces, use: Math.round(st.utilization * 100) })}</span>
        {layout.unplaced.length > 0 && <span className="notice warn">{t('toast.unplaced', { n: layout.unplaced.length })}</span>}
      </figcaption>
    </figure>
  );
}

/* ---------- step 3: the machine file ---------- */

function ExportStep() {
  const { t, lang } = useT();
  const state = useStore(projectStore, s => s);
  const profile = activeProfile(state);
  const paths = useStore(uiStore, s => s.toolpaths);
  const busy = useStore(uiStore, s => s.toolpathBusy);
  const confirmed = useStore(uiStore, s => s.confirmed);
  const issues = useIssues();
  const layout = activeLayout(state.project);
  const blocked = hasBlocking(issues), ready = canExportMachineFiles();
  const errors = issues.filter(i => i.severity === 'error'), warnings = issues.filter(i => i.severity === 'warning');
  const ok = readiness(profile);
  return (
    <>
      <div className="field wide">
        <label htmlFor="q-profile">{t('machine.profile')}</label>
        <div className="tt-row">
          <select id="q-profile" value={profile.id} onChange={e => commit(p => ({ ...p, profileId: e.target.value }))} data-testid="q-profile">
            {state.profiles.map(p => <option key={p.id} value={p.id}>{p.name || '—'}</option>)}
          </select>
          <button type="button" className="icon-btn" title={t('quick.machineSettings')} aria-label={t('quick.machineSettings')} onClick={() => openModal('machine')}><Icon name="gear" size={18} /></button>
        </div>
        <small className="hint">F {profile.feed} · S {profile.power} · {t(`calib.ready.${ok}` as Key)}</small>
      </div>
      {!layout ? <p className="hint">{t('quick.noLayout')}</p>
        : busy || !paths ? <p className="progress-note" role="status">{t('path.busy')}</p> : (
          <>
            <div className="review-sum" data-testid="q-review">
              <span className={'tag ' + (errors.length ? 'bad' : 'ok')}>{errors.length ? t('review.errors', { n: errors.length }) : t('review.ok')}</span>
              {warnings.length > 0 && <span className="tag warn">{t('review.warnings', { n: warnings.length })}</span>}
              <span className="tag">{t('quick.length', { m: (paths.sheets.reduce((n, s) => n + s.length, 0) / 1000).toFixed(2) })}</span>
            </div>
            {[...errors, ...warnings].length > 0 && (
              <ul className="notices">
                {[...errors, ...warnings].map((i, n) => (
                  <li key={n} className={'notice ' + (i.severity === 'error' ? 'bad' : 'warn')}>
                    {i.sheet >= 0 && <b>{t('review.sheet', { n: i.sheet + 1 })} </b>}{validationText(lang, i.code, i.detail)}
                  </li>
                ))}
              </ul>
            )}
            {blocked ? (
              <p className="notice bad">{t('review.blocked')} <button type="button" className="link" onClick={() => go('path')}>{t('nav.section.path')}</button></p>
            ) : (
              <div className={'confirm-box' + (confirmed ? ' on' : '')}>
                <Check label={t('export.confirm')} checked={confirmed} onChange={v => uiStore.patch({ confirmed: v })} testId="q-confirm" />
              </div>
            )}
            <details className="advanced">
              <summary>{t('export.safety')}</summary>
              <ul className="checklist advanced-body"><li>{t('export.s1')}</li><li>{t('export.s2')}</li><li>{t('export.s3')}</li><li>{t('export.s4')}</li></ul>
            </details>
            <button type="button" className="btn primary block big" disabled={!ready} onClick={() => (paths.sheets.length > 1 ? downloadZip() : downloadTap(0))} data-testid="q-download-tap">
              <Icon name="download" size={18} />{t(paths.sheets.length > 1 ? 'quick.downloadAll' : 'quick.downloadTap')}
            </button>
            {!ready && !blocked && <p className="hint">{t('export.needConfirm')}</p>}
            <div className="btn-row">
              <button type="button" className="btn" onClick={() => paths.sheets.forEach((_, i) => downloadSvg(i))} data-testid="q-download-svg"><Icon name="file" size={16} />{t('quick.downloadSvg')}</button>
              <button type="button" className="btn" onClick={() => openModal('gcode')} data-testid="q-gcode"><Icon name="code" size={16} />{t('gcode.review')}</button>
            </div>
            <p className="hint small">{t('review.disclaimer')}</p>
          </>
        )}
    </>
  );
}

/**
 * Quick job: the whole job in three steps on one screen — type the text (or import an SVG), put it on the foam, download
 * the machine file. Everything runs on the same engines as the full workspace, which stays one click away.
 */
export function QuickJob() {
  const { t } = useT();
  const step = useStore(quickStore, s => s.step);
  const busy = useStore(quickStore, s => s.busy);
  const designs = useStore(projectStore, s => s.project.designs.length);
  const text = useStore(textStore, s => s.text.trim().length > 0 && !textProblems(s).text && !textProblems(s).settings);
  const layoutOk = useStore(projectStore, s => !!activeLayout(s.project) && !layoutOutdated(s.project, activeLayout(s.project)));
  const job = useStore(uiStore, s => !!s.job);
  const sent = useStore(textStore, () => textIsSent()) && designs > 0;
  const confirmed = useStore(uiStore, s => s.confirmed);
  const done: Record<QuickStep, boolean> = { text: sent || (!text && designs > 0), nest: layoutOk, export: confirmed && layoutOk };
  const i = QUICK_STEPS.indexOf(step), next = QUICK_STEPS[i + 1], back = QUICK_STEPS[i - 1];
  const canNext = step === 'text' ? (text || designs > 0) && !busy : step === 'nest' ? layoutOk && !job : false;
  return (
    <div className="quick" data-testid="quick" data-step={step}>
      <header className="quick-head">
        <Steps step={step} done={done} />
        <button type="button" className="btn ghost" onClick={() => go('design')} data-testid="q-advanced" title={t('quick.advancedHint')}>
          <Icon name="sliders" size={16} /><span>{t('quick.advanced')}</span>
        </button>
      </header>
      <div className="quick-body">
        <section className="quick-form" aria-labelledby="quick-title">
          <h1 id="quick-title" className="quick-title">{t(`quick.title.${step}` as Key)}</h1>
          <div className="quick-fields">
            {step === 'text' ? <TextStep /> : step === 'nest' ? <NestStep /> : <ExportStep />}
          </div>
          <footer className="quick-foot">
            {back && <button type="button" className="btn" onClick={() => void goStep(back)} data-testid="q-back"><Icon name="left" size={16} />{t('quick.back')}</button>}
            {next && (
              <button type="button" className="btn primary big" disabled={!canNext} onClick={() => void goStep(next)} data-testid="q-next">
                {busy ? t('tt.converting') : t(`quick.next.${next}` as Key)}<Icon name="arrowRight" size={18} />
              </button>
            )}
          </footer>
        </section>
        <section className="quick-view" aria-label={t('quick.preview')}>
          {step === 'text' ? <TextView /> : <SheetView withPath={step === 'export'} />}
        </section>
      </div>
    </div>
  );
}
