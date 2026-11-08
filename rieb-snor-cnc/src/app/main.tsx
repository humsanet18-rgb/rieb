import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/battambang/khmer-400.css';
import '@fontsource/battambang/khmer-700.css';
import '@fontsource/moul/khmer-400.css';
import '../styles/app.css';
import '../styles/shell.css';
import { ProjectFileError, readProject } from '../services/project-io';
import { loadProfiles, loadProject, saveProfiles, StorageError } from '../services/db';
import { defaultProfile } from '../features/nesting/model';
import { lastProjectId, loadInto, projectStore, rememberLast } from '../stores/project-store';
import { installSession } from './session';
import { toast } from '../stores/ui-store';
import { tr } from './i18n';
import { App } from './App';
import { ErrorBoundary } from './ErrorBoundary';
import { installRuntimeLog, recordStartup } from '../features/audit/runtime-log';

// First, so errors during startup are seen by the system audit too.
installRuntimeLog();

async function restore() {
  installSession();
  const t0 = performance.now();
  try {
    const profiles = await loadProfiles();
    if (profiles.length) projectStore.patch({ profiles });
    else await saveProfiles([defaultProfile()]);
    const id = lastProjectId();
    const stored = id ? await loadProject(id) : undefined;
    // The last document opened in this browser comes back as it was saved. Without one, the app starts on an empty,
    // unsaved document, which is only stored once something is put on it.
    let restored = false, unreadable: string | undefined;
    if (stored) {
      // A stored project that cannot be read is left untouched in storage (Open lists it); the app starts on a new
      // document and says why, instead of reporting that storage itself is unavailable.
      try { loadInto(readProject(stored)); restored = true; }
      catch (e) { unreadable = e instanceof ProjectFileError ? e.field : e instanceof Error ? e.message : String(e); }
    }
    if (!restored) rememberLast(projectStore.get().project.id);
    if (unreadable && stored) setTimeout(() => toast(tr('open.failed', { name: stored.name ?? stored.id, why: unreadable! }), true), 500);
    recordStartup({ ms: Math.round(performance.now() - t0), storage: 'ok', restored, unreadable });
  } catch (e) {
    // Without IndexedDB the app still works; the status in the top bar says nothing is being saved. A tab still on an
    // older version can hold the database during an update: then closing that tab is all it takes, so say so.
    const blocked = e instanceof StorageError && e.reason === 'blocked';
    projectStore.patch({ saveState: 'error', saveError: blocked ? 'blocked' : 'unavailable' });
    if (blocked) setTimeout(() => toast(tr('save.error.blocked'), true), 500);
    recordStartup({ ms: Math.round(performance.now() - t0), storage: blocked ? 'blocked' : 'unavailable', restored: false });
  }
}

function registerServiceWorker() {
  if (import.meta.env.DEV || !('serviceWorker' in navigator)) return;
  const firstInstall = !navigator.serviceWorker.controller;
  navigator.serviceWorker.register('./sw.js').then(reg => {
    reg.addEventListener('updatefound', () => {
      reg.installing?.addEventListener('statechange', e => {
        if (firstInstall && (e.target as ServiceWorker).state === 'activated') toast(tr('toast.offline'));
      });
    });
  }).catch(() => undefined);
}

void restore().finally(() => {
  createRoot(document.getElementById('root')!).render(<StrictMode><ErrorBoundary><App /></ErrorBoundary></StrictMode>);
  registerServiceWorker();
});
