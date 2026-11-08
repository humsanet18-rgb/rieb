import { saveFile } from '../../services/download';
import { CATEGORIES, type AuditRun, type Category, type CheckResult, type Status } from './types';

export const CATEGORY_NAMES: Record<Category, string> = {
  health: 'Application health', data: 'Project and data integrity', khmer: 'Khmer typography', export: 'SVG and CNC export', security: 'Security', ui: 'Interface and layout'
};
export const STATUS_NAMES: Record<Status, string> = {
  pass: 'Passed', warn: 'Warning', fail: 'Failed', skipped: 'Not applicable now', manual: 'Manual check', error: 'Check could not run', info: 'Information'
};

/** File name for a run's report: audit-2026-11-08-1432.json */
export function reportName(run: AuditRun, ext: 'json' | 'html'): string {
  const d = new Date(run.finishedAt), p = (n: number) => String(n).padStart(2, '0');
  return `audit-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.${ext}`;
}

/** The run exactly as stored, with a note on how to read it. */
export function toJson(run: AuditRun): string {
  return JSON.stringify({
    format: 'rieb-snor-audit', version: 1,
    note: 'Automatic checks (kind "auto") ran in the browser named in environment, at checkedAt. Manual checks (kind "manual") list work for a person and claim no result. "skipped" means the check did not apply at that moment; "error" means the check itself could not run.',
    ...run
  }, null, 2);
}

const esc = (s: string): string => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'medium' });
const ORDER: Status[] = ['fail', 'error', 'warn', 'manual', 'skipped', 'info', 'pass'];

function row(r: CheckResult): string {
  return `<details class="r ${r.status}"${r.status === 'fail' || r.status === 'warn' ? ' open' : ''}>
<summary><span class="st">${esc(STATUS_NAMES[r.status])}</span><span class="sev ${r.severity}">${esc(r.severity)}</span><b>${esc(r.title)}</b><span class="kind">${r.kind === 'auto' ? 'Automatic' : 'Manual'}</span></summary>
<p><b>Found:</b> ${esc(r.summary)}</p>
<p><b>Component:</b> <code>${esc(r.component)}</code></p>
<p><b>What it checks:</b> ${esc(r.explain)}</p>
<p><b>Recommendation:</b> ${esc(r.recommend)}</p>
<p><b>Fix status:</b> ${esc(r.fix)}${r.fixedAt ? ` (${esc(when(r.fixedAt))})` : ''} · <b>Checked:</b> ${esc(when(r.checkedAt))} in ${r.ms} ms · <code>${esc(r.id)}</code></p>
${r.evidence.length ? `<pre>${esc(r.evidence.join('\n'))}</pre>` : ''}
</details>`;
}

/** A self-contained page: no scripts, no outside files, every value escaped. */
export function toHtml(run: AuditRun): string {
  const s = run.score, e = run.environment;
  const sections = CATEGORIES.map(c => {
    const list = run.results.filter(r => r.category === c).sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status));
    return list.length ? `<section><h2>${esc(CATEGORY_NAMES[c])}</h2>${list.map(row).join('\n')}</section>` : '';
  }).join('\n');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>System audit ${esc(when(run.finishedAt))}</title>
<style>
:root{--ink:#1b2430;--ink2:#4c5867;--line:#d8dee6;--bg:#fff;--ok:#157a3c;--warn:#9a5800;--bad:#c0262d;--soft:#f3f5f8}
@media (prefers-color-scheme:dark){:root{--ink:#e7ecf2;--ink2:#a9b4c2;--line:#2c3644;--bg:#121820;--ok:#4fd18a;--warn:#f2bd4b;--bad:#ff8a80;--soft:#1a222d}}
body{font:14px/1.6 system-ui,"Khmer OS Battambang",Battambang,sans-serif;color:var(--ink);background:var(--bg);max-width:1000px;margin:0 auto;padding:16px}
h1{font-size:22px;margin:0 0 4px}h2{font-size:17px;margin:24px 0 8px;border-bottom:1px solid var(--line);padding-bottom:4px}
.meta{color:var(--ink2);font-size:13px}.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;margin:14px 0}
.card{border:1px solid var(--line);border-radius:8px;padding:8px 10px}.card b{display:block;font-size:20px}
details{border:1px solid var(--line);border-radius:8px;margin:6px 0;padding:6px 10px;background:var(--soft)}
summary{cursor:pointer;display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center}summary b{flex:1;min-width:200px}
.st{font-weight:700;font-size:12px}.fail .st,.error .st{color:var(--bad)}.warn .st{color:var(--warn)}.pass .st{color:var(--ok)}
.sev,.kind{font-size:11px;border:1px solid var(--line);border-radius:99px;padding:0 7px;color:var(--ink2)}
pre{white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.5 ui-monospace,monospace;background:var(--bg);border:1px solid var(--line);border-radius:6px;padding:8px}
code{font:12px ui-monospace,monospace;overflow-wrap:anywhere}p{margin:4px 0}
</style></head><body>
<h1>រៀបអក្សរ CNC — System audit</h1>
<p class="meta">Finished ${esc(when(run.finishedAt))} · scope: ${esc(run.scope.kind)}${run.scope.target ? ` (${esc(run.scope.target)})` : ''}${run.cancelled ? ' · stopped before the end' : ''}<br>
${esc(e.app)} · build ${esc(e.build)} · commit ${esc(e.commit)}<br>
${esc(e.userAgent)}<br>Window ${esc(e.viewport)} (${esc(e.screen)}) · language ${esc(e.lang)} · ${esc(e.url)} · ${e.online ? 'online' : 'offline'}</p>
<div class="cards">
<div class="card">Health score<b>${s.health === null ? '—' : `${s.health} / 100`}</b></div>
<div class="card">Passed<b>${s.passed}</b></div><div class="card">Failed<b>${s.failed}</b></div><div class="card">Warnings<b>${s.warnings}</b></div>
<div class="card">Critical issues<b>${s.critical}</b></div><div class="card">Manual<b>${s.manual}</b></div><div class="card">Not applicable / could not run<b>${s.skipped + s.errors}</b></div>
</div>
<p class="meta">The score counts only automatic checks that ran (passed, warning, failed), weighted by severity (critical 8, high 4, medium 2, low 1; a warning earns half). Manual items are work for a person; this report claims no result for them. Physical machine behaviour is not verified by any automatic check.</p>
${sections}
</body></html>
`;
}

export function downloadReport(run: AuditRun, kind: 'json' | 'html'): void {
  if (kind === 'json') saveFile(reportName(run, 'json'), toJson(run), 'application/json');
  else saveFile(reportName(run, 'html'), toHtml(run), 'text/html');
}
