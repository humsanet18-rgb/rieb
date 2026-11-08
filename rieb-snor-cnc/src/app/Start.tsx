import { useEffect, useMemo, useState } from 'react';
import { Icon, type IconName } from '../components/icons';
import { ProjectThumb } from '../components/ProjectThumb';
import { projectThumb } from '../services/thumbnail';
import { FontSample } from '../features/text/FontStudio';
import { fontPrefs } from '../features/text/font-prefs';
import { editText, textStore } from '../features/text/text-store';
import { openProject, openView } from '../features/projects/OpenDialog';
import { trashBusy, trashProjects, trashVersion } from '../features/projects/trash';
import { startTextTool, textTool } from '../features/design/text-tool';
import { listProjects, type ProjectSummary } from '../services/db';
import { activeLayout, flushSave, projectStore } from '../stores/project-store';
import { useStore } from '../stores/store';
import { go, goView, openModal } from '../stores/ui-store';
import { addSample, freshDocument } from './actions';
import { useT } from './i18n';

/** New work always starts in its own document; only an untouched new document is reused. */
async function startNew(then: () => void): Promise<void> {
  if (await freshDocument()) then();
}

function Action({ icon, title, sub, onClick, testId, primary }: { icon: IconName; title: string; sub: string; onClick: () => void; testId: string; primary?: boolean }) {
  return (
    <button type="button" className={'start-action' + (primary ? ' primary' : '')} onClick={onClick} data-testid={testId}>
      <span className="start-icon"><Icon name={icon} size={22} /></span>
      <span className="start-text"><b>{title}</b><small>{sub}</small></span>
    </button>
  );
}

/** The fonts used last, each shown in itself; one starts a new document with the Text tool in that font. */
function RecentFonts() {
  const { t } = useT();
  const recent = useStore(fontPrefs, s => s.recent), fonts = useStore(textStore, s => s.fonts);
  const list = recent.map(id => fonts.find(f => f.id === id)).filter(f => !!f).slice(0, 6);
  if (!list.length) return null;
  return (
    <section className="start-box" aria-labelledby="start-fonts" data-testid="start-fonts">
      <h2 id="start-fonts">{t('start.fonts')}</h2>
      <ul className="start-font-list">
        {list.map(f => (
          <li key={f.id}>
            <button type="button" onClick={() => void startNew(() => { textTool.patch({ many: false }); editText({ fontId: f.id }); go('design'); startTextTool('text'); })} data-testid={`start-font-${f.id}`}>
              <FontSample font={f} text="កខគ" />
              <small>{f.label}</small>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * The Start screen: start new work (each in its own document), open saved documents, or continue the open one. It does
 * not change any document by itself.
 */
export function Start() {
  const { t, lang } = useT();
  const project = useStore(projectStore, s => s.project);
  const pristine = useStore(projectStore, s => s.pristine);
  const [recent, setRecent] = useState<ProjectSummary[] | null>(null);
  const version = useStore(trashVersion, s => s), busy = useStore(trashBusy, s => s);
  useEffect(() => { void flushSave().then(listProjects).then(setRecent).catch(() => setRecent([])); }, [version]);
  const thumb = useMemo(() => projectThumb(project), [project]);
  const others = (recent ?? []).filter(r => r.id !== project.id).slice(0, 6);
  const date = (iso: string) => new Date(iso).toLocaleDateString(lang === 'km' ? 'km-KH' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const pieces = project.designs.reduce((n, d) => n + d.qty * d.parts.length, 0);
  const objects = (project.document?.layers ?? []).reduce((n, l) => n + l.items.length, 0);
  return (
    <div className="start-page" data-testid="home">
      <header className="start-head">
        <img src={`${import.meta.env.BASE_URL}icon-192.png`} width="56" height="56" alt="" />
        <div>
          <h1>{t('start.title')}</h1>
          <p>{t('start.sub')}</p>
        </div>
      </header>

      <div className="start-grid">
        <div className="start-col">
          <section className="start-actions" aria-label={t('shell.start')}>
            <Action icon="new" title={t('start.new')} sub={t('start.new.sub')} primary testId="start-new"
              onClick={() => void startNew(() => { go('design'); startTextTool('text'); })} />
            <Action icon="send" title={t('start.quick')} sub={t('start.quick.sub')} testId="home-quick" onClick={() => void startNew(() => go('quick'))} />
            <Action icon="open" title={t('start.open')} sub={t('start.open.sub')} testId="start-open" onClick={() => go('projects')} />
            <Action icon="upload" title={t('start.import')} sub={t('start.import.sub')} testId="start-import" onClick={() => void startNew(() => { goView('cut'); openModal('import'); })} />
            <Action icon="file" title={t('start.sample')} sub={t('start.sample.sub')} testId="start-sample" onClick={() => void startNew(() => { goView('cut'); void addSample('block-letters.svg'); })} />
          </section>

          <section className="start-box start-shop">
            <Action icon="shop" title={t('start.workshop')} sub={t('start.workshop.sub')} testId="start-workshop" onClick={() => go('shop')} />
          </section>
        </div>

        <div className="start-col">
          <section className="start-box start-recent" aria-labelledby="start-recent">
            <div className="start-box-head">
              <h2 id="start-recent">{t('start.recent')}</h2>
              <button type="button" className="link" onClick={() => go('projects')} data-testid="start-all">{t('start.all')}</button>
            </div>
            <button type="button" className="start-current" onClick={() => openView(project)} data-testid="home-continue">
              <ProjectThumb thumb={thumb} size={56} />
              <span className="start-doc-text">
                <b>{project.name}</b>
                <small>{pristine ? t('shell.save.new') : t('home.stats', { designs: project.designs.length, pieces, sheets: activeLayout(project)?.sheets.length ?? 0 })} · {t('sb.objects', { n: objects })}</small>
              </span>
              <span className="tag run">{t('start.current')}</span>
              <span className="start-continue">{t('start.continue')}<Icon name="arrowRight" size={16} /></span>
            </button>
            {recent === null ? <p className="progress-note">…</p> : others.length ? (
              <ul className="start-docs" data-testid="start-docs">
                {others.map(r => (
                  <li key={r.id}>
                    <button type="button" onClick={() => void openProject(r.id, r.name)} data-testid={`start-doc-${r.id}`}>
                      <ProjectThumb thumb={r.thumb} size={40} />
                      <span className="start-doc-text"><b>{r.name}</b><small>{t('open.summary', { designs: r.designs, sheets: r.sheets, date: date(r.updatedAt) })}</small></span>
                    </button>
                    <button type="button" className="icon-btn start-doc-delete" disabled={busy} onClick={() => void trashProjects([r])}
                      aria-label={t('trash.deleteNamed', { name: r.name })} data-tip={t('trash.deleteNamed', { name: r.name })} data-testid={`start-delete-${r.id}`}>
                      <Icon name="trash" size={18} />
                    </button>
                  </li>
                ))}
              </ul>
            ) : <p className="empty-note">{t('start.none')}</p>}
          </section>

          <section className="start-box" aria-labelledby="start-steps">
            <h2 id="start-steps">{t('start.steps')}</h2>
            <ol className="start-steps">
              {([1, 2, 3, 4, 5] as const).map(n => <li key={n}><span className="step-num">{n}</span><span>{t(`start.step.${n}`)}</span></li>)}
            </ol>
            <p className="notice warn"><Icon name="warn" size={16} /> {t('home.safety')}</p>
          </section>

          <RecentFonts />
        </div>
      </div>
    </div>
  );
}
