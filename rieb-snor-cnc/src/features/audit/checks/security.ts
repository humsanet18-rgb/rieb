import { LIMITS, parseSvg } from '../../../engines/svg-parser/parse-svg';
import { MAX_PROJECT_BYTES, parseProjectFile } from '../../../services/project-io';
import type { CheckDef } from '../types';
import { appElements, appUrl, describe, fail, fetchStatus, info, manual, pass, plural, skip, warn } from './util';

/** Shapes of credentials that must never ship in the app or sit in its storage. Values are never put in a report. */
const SECRET_PATTERNS: [string, RegExp][] = [
  ['OpenAI/Anthropic-style key', /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{24,}/], ['AWS access key', /\bAKIA[0-9A-Z]{16}\b/], ['GitHub token', /\bgh[pousr]_[A-Za-z0-9]{36,}\b/],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/], ['Slack token', /\bxox[abprs]-[A-Za-z0-9-]{10,}/], ['Private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['Stripe secret key', /\b(?:sk|rk)_live_[A-Za-z0-9]{20,}/], ['Supabase service role or JWT', /\beyJhbGciOi[A-Za-z0-9_-]{20,}\.eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/]
];
const SECRET_NAMES = /(token|secret|passw|api[-_]?key|auth|credential|session)/i;

function secretsIn(text: string): string[] {
  return SECRET_PATTERNS.filter(([, re]) => re.test(text)).map(([name]) => name);
}

/** The app's own JavaScript files loaded so far (same origin only). */
function ownScripts(): string[] {
  const urls = new Set<string>();
  for (const s of document.querySelectorAll<HTMLScriptElement>('script[src]')) urls.add(s.src);
  for (const l of document.querySelectorAll<HTMLLinkElement>('link[rel="modulepreload"]')) urls.add(l.href);
  for (const e of performance.getEntriesByType('resource') as PerformanceResourceTiming[]) if (/\.m?js(\?|$)/.test(e.name)) urls.add(e.name);
  return [...urls].filter(u => { try { return new URL(u).origin === location.origin; } catch { return false; } }).slice(0, 80);
}

function cspDirectives(policy: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const part of policy.split(';')) {
    const [name, ...values] = part.trim().split(/\s+/);
    if (name) out.set(name.toLowerCase(), values);
  }
  return out;
}

export const securityChecks: CheckDef[] = [
  {
    id: 'security.bundle-secrets', category: 'security', kind: 'auto', title: 'audit.c.bundleSecrets', severity: 'critical', component: 'Built JavaScript (dist/assets)',
    explain: 'Downloads the app’s own JavaScript files as the browser received them and searches them for the shapes of API keys, tokens and private keys. Anything found there is public to every visitor.',
    recommend: 'Remove the key from the source and the build, rotate it at its provider at once, and keep secrets on a server, never in browser code.',
    timeout: 60000,
    run: async () => {
      const urls = ownScripts();
      if (!urls.length) return skip('No script files of the app were found to scan.');
      const found: string[] = [];
      let scanned = 0, bytes = 0;
      for (const url of urls) {
        const r = await fetchStatus(url);
        if (!r.res || !r.ok) continue;
        const text = await r.res.text();
        scanned++; bytes += text.length;
        for (const kind of secretsIn(text)) found.push(`${kind} in ${new URL(url).pathname}`);
      }
      const ev = [`Scanned ${plural(scanned, 'file')}, ${(bytes / 1024).toFixed(0)} kB`, ...found];
      return found.length ? fail(`Possible secrets found in the app’s JavaScript: ${found.length}.`, ev) : pass(`No key, token or private key patterns in ${plural(scanned, 'script file')}.`, ev);
    }
  },
  {
    id: 'security.storage-secrets', category: 'security', kind: 'auto', title: 'audit.c.storageSecrets', severity: 'high', component: 'localStorage, sessionStorage',
    explain: 'The app keeps preferences, text presets and the audit history in this browser’s local storage. This looks for anything shaped or named like a credential there (names only are reported, never values).',
    recommend: 'Remove the entry; local storage is readable by any script on this origin and by anyone using this browser profile.',
    run: async () => {
      const ev: string[] = [], hits: string[] = [];
      for (const [label, store] of [['localStorage', localStorage], ['sessionStorage', sessionStorage]] as const) {
        for (let i = 0; i < store.length; i++) {
          const key = store.key(i)!, value = store.getItem(key) ?? '';
          const kinds = secretsIn(value), named = SECRET_NAMES.test(key);
          ev.push(`${label} “${key}”: ${(value.length / 1024).toFixed(1)} kB${kinds.length ? ` — looks like ${kinds.join(', ')}` : ''}${named ? ' — credential-like name' : ''}`);
          if (kinds.length || named) hits.push(key);
        }
      }
      return hits.length ? fail(`${plural(hits.length, 'storage entry', 'storage entries')} look like credentials: ${hits.join(', ')}.`, ev) : pass('No credential-like entries in local or session storage.', ev);
    }
  },
  {
    id: 'security.network', category: 'security', kind: 'auto', title: 'audit.c.network', severity: 'high', component: 'Whole app (network requests)',
    explain: 'The app promises that files never leave the device. This lists every address the page has requested since it loaded (from the browser’s own resource timing) and flags any outside the app’s origin.',
    recommend: 'Find what requested the outside address and remove it, or bundle the resource with the app.',
    run: async () => {
      const entries = [performance.getEntriesByType('navigation'), performance.getEntriesByType('resource')].flat() as PerformanceResourceTiming[];
      const origins = new Map<string, number>();
      for (const e of entries) {
        if (!/^https?:/.test(e.name)) continue;
        const o = new URL(e.name).origin;
        origins.set(o, (origins.get(o) ?? 0) + 1);
      }
      const outside = [...origins].filter(([o]) => o !== location.origin);
      const ev = [...origins].map(([o, n]) => `${o === location.origin ? '✓' : '✗'} ${o}: ${plural(n, 'request')}`);
      return outside.length ? fail(`Requests went to ${plural(outside.length, 'outside address', 'outside addresses')}.`, ev) : pass(`All ${plural(entries.length, 'request')} since loading stayed on ${location.origin}.`, ev);
    }
  },
  {
    id: 'security.csp', category: 'security', kind: 'auto', title: 'audit.c.csp', severity: 'high', component: 'vite.config.ts (Content-Security-Policy), vercel.json',
    explain: 'The Content-Security-Policy tells the browser to run only the app’s own scripts and contact only its own server, which blocks injected scripts even if one got in.',
    recommend: 'Keep default-src \'self\', object-src \'none\' and a script-src without \'unsafe-inline\' or \'unsafe-eval\'. The development server has none by design; check the production build.',
    run: async () => {
      const meta = document.querySelector<HTMLMetaElement>('meta[http-equiv="Content-Security-Policy"]')?.content ?? '';
      const r = await fetchStatus(appUrl(''), { cache: 'no-store' });
      const header = r.res?.headers.get('content-security-policy') ?? '';
      const policy = [meta, header].filter(Boolean).join('; ');
      if (!policy) return import.meta.env.DEV ? warn('No Content-Security-Policy: this is the development server, which has none by design.', [], 'Run the audit on the production build (npm run build, npm run preview, or the deployed site).') : fail('The page has no Content-Security-Policy.');
      const d = cspDirectives(policy), ev = [`Source: ${[meta && 'meta tag', header && 'HTTP header'].filter(Boolean).join(' + ')}`, ...[...d].map(([k, v]) => `${k} ${v.join(' ')}`)];
      const script = d.get('script-src') ?? d.get('default-src') ?? [];
      const problems = [
        !(d.get('default-src') ?? []).includes("'self'") && "default-src is not 'self'",
        !(d.get('object-src') ?? []).includes("'none'") && "object-src is not 'none'",
        script.includes("'unsafe-inline'") && "script-src allows 'unsafe-inline'",
        script.includes("'unsafe-eval'") && "script-src allows 'unsafe-eval'",
        script.some(s => s === '*' || s.startsWith('http')) && 'script-src allows outside scripts'
      ].filter(Boolean) as string[];
      return problems.length ? fail(`The policy is weaker than it should be: ${problems.join('; ')}.`, ev) : pass('A strict Content-Security-Policy is in force.', ev);
    }
  },
  {
    id: 'security.headers', category: 'security', kind: 'auto', title: 'audit.c.headers', severity: 'low', component: 'vercel.json (response headers)',
    explain: 'Response headers the server should send: no MIME sniffing, no framing by other sites (clickjacking), a referrer policy, and HTTPS only. Read from the page as the server sends it now.',
    recommend: 'Add the missing headers in vercel.json (or the host’s settings).',
    run: async () => {
      const r = await fetchStatus(appUrl(''), { cache: 'no-store' });
      if (!r.res) return skip(`The page could not be fetched (${r.error}).`);
      const h = r.res.headers, csp = h.get('content-security-policy') ?? '';
      const items: [string, boolean][] = [
        ['X-Content-Type-Options: nosniff', (h.get('x-content-type-options') ?? '').toLowerCase() === 'nosniff'],
        ['Framing blocked (X-Frame-Options or frame-ancestors)', !!h.get('x-frame-options') || /frame-ancestors/.test(csp)],
        ['Referrer-Policy', !!h.get('referrer-policy')],
        ...(location.protocol === 'https:' ? [['Strict-Transport-Security', !!h.get('strict-transport-security')] as [string, boolean]] : [])
      ];
      const ev = items.map(([n, ok]) => `${ok ? '✓' : '✗'} ${n}`);
      if (location.protocol !== 'https:') ev.push(`Served over ${location.protocol.replace(':', '')}, so HTTPS headers do not apply here.`);
      const missing = items.filter(([, ok]) => !ok).map(([n]) => n);
      if (missing.length && (import.meta.env.DEV || ['localhost', '127.0.0.1'].includes(location.hostname))) return warn(`Missing on this local server: ${missing.join(', ')}. The deployed site may add them.`, ev, 'Run the audit on the deployed site to check its real headers.');
      return missing.length ? warn(`Missing headers: ${missing.join(', ')}.`, ev) : pass('The server sends the protective headers.', ev);
    }
  },
  {
    id: 'security.svg', category: 'security', kind: 'auto', title: 'audit.c.svgSafe', severity: 'critical', component: 'src/engines/svg-parser/parse-svg.ts',
    explain: 'SVG files can carry scripts, event handlers, embedded HTML and links to other servers. This feeds a hostile SVG to the app’s reader and checks that nothing in it ran or was fetched, and that only the plain shape was kept.',
    recommend: 'Never insert imported SVG into the page; keep reading it as data only.',
    run: async () => {
      const w = window as unknown as Record<string, unknown>, flag = '__riebAuditSvg';
      delete w[flag];
      const before = performance.getEntriesByType('resource').length;
      const hostile = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="100mm" height="100mm" viewBox="0 0 100 100" onload="window.${flag}=1">
<script>window.${flag}=2</script><image href="https://audit.invalid/x.png" width="10" height="10"/><use xlink:href="https://audit.invalid/a.svg#x"/>
<foreignObject width="10" height="10"><div xmlns="http://www.w3.org/1999/xhtml"><img src="https://audit.invalid/y.png" onerror="window.${flag}=3"/></div></foreignObject>
<rect x="10" y="10" width="50" height="30" fill="#000"/></svg>`;
      const r = parseSvg(hostile);
      await new Promise(res => setTimeout(res, 100));
      const fetched = (performance.getEntriesByType('resource').slice(before) as PerformanceResourceTiming[]).filter(e => e.name.includes('audit.invalid'));
      const ran = w[flag] !== undefined;
      const ev = [`Script or handler ran: ${ran ? 'YES' : 'no'}`, `Outside requests made: ${fetched.length}`, `Shapes kept: ${r.shapes.length}`, `Reported: ${r.issues.map(i => i.code).join(', ')}`];
      delete w[flag];
      return !ran && !fetched.length && r.shapes.length === 1 ? pass('A hostile SVG was read as data only: nothing ran, nothing was fetched, one plain shape kept.', ev) : fail('Reading a hostile SVG had side effects or kept the wrong shapes.', ev);
    }
  },
  {
    id: 'security.files', category: 'security', kind: 'auto', title: 'audit.c.hostileFiles', severity: 'high', component: 'src/services/project-io.ts, src/engines/svg-parser/parse-svg.ts',
    explain: 'Files people open are limited in size and complexity, and project backups are read by a strict reader. This feeds a backup that tries to change JavaScript’s built-in objects (prototype pollution) and a malformed one, and checks both are refused without side effects.',
    recommend: 'Keep every file reader strict: check types and sizes, never merge parsed JSON into existing objects.',
    run: async () => {
      const ev = [`Project backup limit: ${(MAX_PROJECT_BYTES / 1024 / 1024).toFixed(0)} MB`, `SVG limits: ${(LIMITS.fileBytes / 1024 / 1024).toFixed(0)} MB, ${LIMITS.elements.toLocaleString('en')} elements, ${LIMITS.points.toLocaleString('en')} points, ${LIMITS.entities} entities`];
      const refused = (text: string) => { try { parseProjectFile(text); return false; } catch { return true; } };
      const polluted = '{"__proto__":{"auditPolluted":1},"constructor":{"prototype":{"auditPolluted":1}},"format":"rieb-snor-project","version":1,"project":{"__proto__":{"auditPolluted":1}}}';
      const a = refused(polluted), b = refused('{"format":"rieb-snor-project","version":1,"project":'), clean = ({} as Record<string, unknown>).auditPolluted === undefined;
      ev.push(`Polluting backup refused: ${a ? 'yes' : 'NO'}`, `Broken backup refused: ${b ? 'yes' : 'NO'}`, `Built-in objects unchanged: ${clean ? 'yes' : 'NO'}`);
      let bomb = false;
      try { parseSvg(`<!DOCTYPE s [${'<!ENTITY e "x">'.repeat(LIMITS.entities + 1)}]><svg xmlns="http://www.w3.org/2000/svg"/>`); } catch { bomb = true; }
      ev.push(`SVG with too many entities refused: ${bomb ? 'yes' : 'NO'}`);
      return a && b && clean && bomb ? pass('Hostile and broken files are refused without side effects.', ev) : fail('A hostile or broken file was accepted or changed something.', ev);
    }
  },
  {
    id: 'security.dom', category: 'security', kind: 'auto', title: 'audit.c.dom', severity: 'high', component: 'Whole app (React rendering)',
    explain: 'Looks through the page as it is now for inline event handlers (onclick="…"), javascript: links, and embedded frames or plugins — the usual ways injected content runs code.',
    recommend: 'Find what produced the element and render it through React without raw HTML.',
    run: async () => {
      const ev: string[] = [];
      for (const el of appElements<Element>('*')) {
        for (const a of el.getAttributeNames()) if (/^on/i.test(a)) ev.push(`${describe(el)} has ${a}="…"`);
        const href = el.getAttribute('href') ?? el.getAttribute('xlink:href') ?? '';
        if (/^\s*javascript:/i.test(href)) ev.push(`${describe(el)} links to javascript:`);
        if (/^(IFRAME|OBJECT|EMBED)$/.test(el.tagName)) ev.push(`${describe(el)} embeds content`);
      }
      return ev.length ? fail(`${plural(ev.length, 'unsafe element')} on the page.`, ev) : pass('No inline handlers, javascript: links or embedded frames on the page.');
    }
  },
  {
    id: 'security.access', category: 'security', kind: 'auto', title: 'audit.c.access', severity: 'low', component: 'App design (no accounts)',
    explain: 'The app has no sign-in and no server: everything stays in this browser. That keeps work private from the internet, but anyone who can use this browser profile can open, export and delete the projects.',
    recommend: 'Use a separate operating-system account or browser profile per person if access must be limited; export backups for safe keeping.',
    run: async () => info('No authentication by design: access is whoever can use this browser profile. Nothing is sent to a server.')
  },
  {
    id: 'security.local-data', category: 'security', kind: 'auto', title: 'audit.c.localData', severity: 'low', component: 'IndexedDB, localStorage',
    explain: 'Projects (IndexedDB) and settings (localStorage) are stored unencrypted by the browser, like any web app data.',
    recommend: 'Do not store customer secrets in project names or text. Use the operating system’s disk encryption on shared or portable computers.',
    run: async () => {
      let keys = 0, size = 0;
      try { for (let i = 0; i < localStorage.length; i++) { keys++; size += (localStorage.getItem(localStorage.key(i)!) ?? '').length; } } catch { /* blocked */ }
      return info(`Stored unencrypted in this browser: projects in IndexedDB, and ${plural(keys, 'setting')} (${(size / 1024).toFixed(1)} kB) in localStorage.`);
    }
  },
  {
    id: 'security.dependencies', category: 'security', kind: 'manual', title: 'audit.c.deps', severity: 'medium', component: 'package.json, package-lock.json',
    explain: 'Known vulnerabilities in the libraries the app is built from can only be checked against the npm advisory database from the source folder, not from the running app.',
    recommend: 'In the project folder run: npm audit --omit=dev (shipped code) and npm audit (everything). Update what it reports.',
    run: async () => manual('Run npm audit in the source folder; this browser cannot check it.')
  }
];
