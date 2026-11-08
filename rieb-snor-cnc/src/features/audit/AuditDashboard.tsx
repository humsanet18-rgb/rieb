import { useState } from 'react';
import { tr, useT, type Key } from '../../app/i18n';
import { Icon } from '../../components/icons';
import { Modal } from '../../components/modal';
import { ask } from '../../stores/confirm-store';
import { useStore } from '../../stores/store';
import { toast, uiStore } from '../../stores/ui-store';
import { auditStore, clearHistory } from './audit-store';
import { downloadReport } from './report';
import { cancelAudit, runAudit } from './runner';
import { CATEGORIES, type AuditRun, type Category, type CheckResult, type RunScope, type Status } from './types';

type Show = 'all' | 'problems' | 'passed' | 'manual';
const PROBLEM: Status[] = ['fail', 'warn', 'error'];
const ORDER: Status[] = ['fail', 'error', 'warn', 'manual', 'skipped', 'info', 'pass'];
const statusTag: Record<Status, string> = { pass: 'ok', warn: 'warn', fail: 'bad', error: 'bad', manual: 'run', skipped: 'off', info: '' };
const sevTag = { critical: 'bad', high: 'warn', medium: '', low: 'off' } as const;

function matches(r: CheckResult, show: Show): boolean {
  if (show === 'problems') return PROBLEM.includes(r.status);
  if (show === 'passed') return r.status === 'pass';
  if (show === 'manual') return r.status === 'manual' || r.status === 'skipped' || r.status === 'error';
  return true;
}

function Finding({ r, busy }: { r: CheckResult; busy: boolean }) {
  const { t, lang } = useT();
  const when = (iso: string) => new Date(iso).toLocaleString(lang === 'km' ? 'km-KH' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' });
  const fix = r.fix === 'fixed' ? t('audit.fix.fixed', { date: r.fixedAt ? when(r.fixedAt) : '' }) : t(`audit.fix.${r.fix}` as Key);
  return (
    <details className={`audit-finding ${r.status}`} open={r.status === 'fail' || r.status === 'error'} data-testid={`audit-${r.id}`} data-status={r.status}>
      <summary>
        <span className={`tag ${statusTag[r.status]}`} data-testid="audit-status">{t(`audit.status.${r.status}` as Key)}</span>
        <b className="audit-title">{r.title}</b>
        <span className={`tag ${sevTag[r.severity]}`}>{t(`audit.sev.${r.severity}` as Key)}</span>
        <span className="tag">{t(`audit.kind.${r.kind}` as Key)}</span>
        <span className={`tag ${r.fix === 'open' ? 'bad' : r.fix === 'fixed' || r.fix === 'ok' ? 'ok' : 'off'}`} data-testid="audit-fix">{fix}</span>
      </summary>
      <dl className="audit-body">
        <dt>{t('audit.found')}</dt><dd lang="en" data-testid="audit-summary">{r.summary}</dd>
        <dt>{t('audit.component')}</dt><dd lang="en"><code>{r.component}</code></dd>
        <dt>{t('audit.explain')}</dt><dd lang="en">{r.explain}</dd>
        <dt>{t('audit.recommend')}</dt><dd lang="en">{r.recommend}</dd>
        {r.evidence.length > 0 && <><dt>{t('audit.evidence')}</dt><dd><pre lang="en" data-testid="audit-evidence">{r.evidence.join('\n')}</pre></dd></>}
      </dl>
      <div className="audit-foot">
        <small>{t('audit.checkedAt', { date: when(r.checkedAt), ms: r.ms })} · <code>{r.id}</code></small>
        <button type="button" className="btn small" disabled={busy} onClick={() => void runAudit({ kind: 'single', target: r.id })} data-testid={`audit-run-${r.id}`}>
          <Icon name="rotate" size={15} />{t('audit.runOne')}
        </button>
      </div>
    </details>
  );
}

function Cards({ run }: { run: AuditRun }) {
  const { t, lang } = useT();
  const s = run.score, tone = s.health === null ? '' : s.health >= 90 ? 'ok' : s.health >= 70 ? 'warn' : 'bad';
  const card = (label: string, value: string | number, testId: string, cls = '') => (
    <div className={`stat-card ${cls}`} data-testid={testId}><span>{label}</span><b>{value}</b></div>
  );
  return (
    <div className="stat-grid audit-cards">
      <div className={`stat-card ${tone}`} data-testid="audit-score" title={t('audit.scoreHint')}>
        <span>{t('audit.score')}</span><b>{s.health === null ? '—' : `${s.health}/100`}</b><small>{t('audit.scoreHint')}</small>
      </div>
      {card(t('audit.passed'), s.passed, 'audit-passed', s.passed ? 'ok' : '')}
      {card(t('audit.failed'), s.failed, 'audit-failed', s.failed ? 'bad' : '')}
      {card(t('audit.warnings'), s.warnings, 'audit-warnings', s.warnings ? 'warn' : '')}
      {card(t('audit.critical'), s.critical, 'audit-critical', s.critical ? 'bad' : '')}
      {card(t('audit.manual'), s.manual + s.skipped + s.errors, 'audit-manual')}
      {card(t('audit.last'), new Date(run.finishedAt).toLocaleString(lang === 'km' ? 'km-KH' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' }), 'audit-last')}
    </div>
  );
}

function History({ list, current, onShow }: { list: AuditRun[]; current: string | undefined; onShow: (id: string) => void }) {
  const { t, lang } = useT();
  if (!list.length) return <p className="empty-note">{t('audit.historyNone')}</p>;
  const scope = (s: RunScope) => s.kind === 'category' ? t('audit.scope.category', { name: t(`audit.cat.${s.target}` as Key) }) : t(`audit.scope.${s.kind}` as Key);
  const clear = async () => {
    if (await ask({ title: tr('audit.historyClear'), body: tr('audit.historyClear.body', { n: list.length }), action: tr('audit.historyClear'), danger: true })) clearHistory();
  };
  return (
    <section className="audit-history" data-testid="audit-history">
      <h3>{t('audit.historyTitle')}</h3>
      <ul className="plain-list">
        {list.map(r => (
          <li key={r.id} className={r.id === current ? 'on' : ''} data-testid={`audit-history-${r.id}`}>
            <span>
              <b>{new Date(r.finishedAt).toLocaleString(lang === 'km' ? 'km-KH' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</b>
              <small> · {t('audit.historyRow', { scope: scope(r.scope), score: r.score.health ?? '—', failed: r.score.failed, warnings: r.score.warnings })}{r.cancelled ? ` · ${t('audit.stopped')}` : ''} · {r.environment.viewport}</small>
            </span>
            <button type="button" className="btn small" disabled={r.id === current} onClick={() => onShow(r.id)}>{t('audit.open')}</button>
          </li>
        ))}
      </ul>
      <button type="button" className="btn small danger" onClick={() => void clear()} data-testid="audit-history-clear"><Icon name="trash" size={15} />{t('audit.historyClear')}</button>
    </section>
  );
}

/**
 * Help → System audit: runs real checks of this app in this browser and shows what they found, with the health score,
 * history, and reports to export. Automatic checks never claim more than they measured; manual items say so.
 */
export function AuditDashboard() {
  const { t } = useT();
  const history = useStore(auditStore, s => s.history), running = useStore(auditStore, s => s.running), stored = useStore(auditStore, s => s.stored);
  const [viewId, setViewId] = useState<string | null>(null);
  const [cat, setCat] = useState<Category | 'all'>('all');
  const [show, setShow] = useState<Show>('all');
  const [historyOpen, setHistoryOpen] = useState(false);
  const latest = history[0], run = (viewId && history.find(r => r.id === viewId)) || latest;
  const old = !!run && !!latest && run.id !== latest.id;
  const busy = !!running;
  const failedNow = latest?.results.filter(r => PROBLEM.includes(r.status)).length ?? 0;

  const start = (scope: RunScope) => void runAudit(scope).then(r => {
    setViewId(null);
    if (!r && scope.kind === 'failed') toast(tr('audit.noFailed'));
  });
  const results = (run?.results ?? []).filter(r => (cat === 'all' || r.category === cat) && matches(r, show))
    .sort((a, b) => CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category) || ORDER.indexOf(a.status) - ORDER.indexOf(b.status));

  return (
    <Modal size="workspace" title={t('audit.title')} subtitle={t('audit.sub')} icon="audit" testId="audit-modal" onClose={() => uiStore.patch({ dialog: null })}
      busy={busy ? t('audit.busy') : null} onStop={cancelAudit}
      footer={<div className="modal-foot-row audit-actions">
        <button type="button" className="btn" disabled={!run} onClick={() => run && downloadReport(run, 'json')} data-testid="audit-export-json"><Icon name="download" size={16} />{t('audit.exportJson')}</button>
        <button type="button" className="btn" disabled={!run} onClick={() => run && downloadReport(run, 'html')} data-testid="audit-export-html"><Icon name="download" size={16} />{t('audit.exportHtml')}</button>
        <span className="grow" />
        <button type="button" className={'btn' + (historyOpen ? ' on' : '')} aria-pressed={historyOpen} onClick={() => setHistoryOpen(o => !o)} data-testid="audit-history-toggle">
          <Icon name="history" size={16} />{t('audit.history', { n: history.length })}
        </button>
      </div>}>
      <div className="audit" data-testid="audit">
        <div className="audit-controls">
          <button type="button" className="btn primary" disabled={busy} onClick={() => start({ kind: 'full' })} data-testid="audit-run-full"><Icon name="audit" size={16} />{t('audit.runFull')}</button>
          <div className="audit-cat">
            <label htmlFor="audit-cat" className="visually-hidden">{t('audit.category')}</label>
            <select id="audit-cat" value={cat} onChange={e => setCat(e.target.value as Category | 'all')} data-testid="audit-category">
              <option value="all">{t('audit.cat.all')}</option>
              {CATEGORIES.map(c => <option key={c} value={c}>{t(`audit.cat.${c}` as Key)}</option>)}
            </select>
            <button type="button" className="btn" disabled={busy || cat === 'all'} onClick={() => cat !== 'all' && start({ kind: 'category', target: cat })} data-testid="audit-run-category">{t('audit.runCategory')}</button>
          </div>
          <button type="button" className="btn" disabled={busy || !failedNow} onClick={() => start({ kind: 'failed' })} data-testid="audit-rerun-failed"><Icon name="rotate" size={16} />{t('audit.rerunFailed')}</button>
          {busy && <button type="button" className="btn danger" onClick={cancelAudit} data-testid="audit-stop">{t('audit.stop')}</button>}
        </div>

        {running && (
          <div className="audit-progress" role="status" data-testid="audit-progress">
            <progress max={running.total} value={running.done} />
            <span>{t('audit.running', { done: running.done + 1, total: running.total, name: running.current })}</span>
          </div>
        )}
        {!stored && <p className="notice warn" role="alert"><Icon name="warn" size={16} /> {t('audit.notStored')}</p>}

        {historyOpen && <History list={history} current={run?.id} onShow={id => { setViewId(id); setHistoryOpen(false); }} />}

        {!run ? <p className="empty-note" data-testid="audit-never">{t('audit.never')}</p> : (
          <>
            {old && (
              <p className="notice" data-testid="audit-viewing">
                {t('audit.viewing', { date: new Date(run.finishedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) })}
                <button type="button" className="link" onClick={() => setViewId(null)}>{t('audit.backLatest')}</button>
              </p>
            )}
            <Cards run={run} />
            <p className="notice warn"><Icon name="warn" size={16} /> {t('audit.physical')}</p>
            <div className="audit-filters" role="group" aria-label={t('audit.filter')}>
              {(['all', 'problems', 'passed', 'manual'] as Show[]).map(s => (
                <button key={s} type="button" className={'btn small' + (show === s ? ' primary' : '')} aria-pressed={show === s} onClick={() => setShow(s)} data-testid={`audit-show-${s}`}>
                  {t(`audit.filter.${s}` as Key)}
                </button>
              ))}
              <small className="hint">{t('audit.english')}</small>
            </div>
            {!results.length && <p className="empty-note">{t('audit.none')}</p>}
            {CATEGORIES.filter(c => results.some(r => r.category === c)).map(c => (
              <section key={c} className="audit-group" data-testid={`audit-group-${c}`}>
                <h3>{t(`audit.cat.${c}` as Key)}</h3>
                {results.filter(r => r.category === c).map(r => <Finding key={r.id} r={r} busy={busy} />)}
              </section>
            ))}
          </>
        )}
      </div>
    </Modal>
  );
}
