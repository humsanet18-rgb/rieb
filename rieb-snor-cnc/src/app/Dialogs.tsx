import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { Icon, type IconName } from '../components/icons';
import { Check, Dialog } from '../components/ui';
import { ReportDialog } from '../features/svg-import/ReportDialog';
import { ImportModal } from '../features/svg-import/ImportModal';
import { TextModal } from '../features/text/TextModal';
import { NestModal } from '../features/nesting/NestModal';
import { ToolpathModal } from '../features/cutting-path/ToolpathModal';
import { MachineModal } from '../features/machine-settings/MachineModal';
import { GcodeModal } from '../features/export/GcodeModal';
import { ExportModal } from '../features/export/ExportModal';
import { DesignDialogs } from '../features/design/DesignDialogs';
import { CustomizeOptions, PageOptions, ProductionOptions, TextOptions, WorkspaceOptions } from '../features/design/OptionsDialog';
import { LocalFontsButton, openFontStudio } from '../features/text/FontPicker';
import { defaultProfile } from '../features/nesting/model';
import { clearAll } from '../services/db';
import { ask } from '../stores/confirm-store';
import { flushSave, projectStore } from '../stores/project-store';
import { useStore } from '../stores/store';
import { savePrefs, toast, uiStore, type ToolModal } from '../stores/ui-store';
import { tr, useT, type Key } from './i18n';
import { createProject } from './actions';

const close = () => uiStore.patch({ dialog: null });

function HelpDialog() {
  const { t } = useT();
  return (
    <Dialog title={t('help.title')} onClose={close}>
      <p>{t('help.flow')}</p>
      {([1, 2, 3, 4, 5] as const).map(n => (
        <section key={n}><h3>{t(`help.h${n}`)}</h3><p>{t(`help.b${n}`)}</p></section>
      ))}
    </Dialog>
  );
}

const size = (b: number) => (b > 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${(b / 1e6).toFixed(1)} MB`);

function Storage() {
  const { t } = useT();
  const [usage, setUsage] = useState<string | null>(null);
  useEffect(() => {
    navigator.storage?.estimate?.().then(e => {
      if (e.usage !== undefined && e.quota) setUsage(t('settings.storageUse', { used: size(e.usage), quota: size(e.quota) }));
    }).catch(() => undefined);
  }, [t]);
  const wipe = async () => {
    if (!await ask({ title: tr('confirm.clear'), body: tr('settings.clearConfirm'), action: tr('confirm.deleteAll'), danger: true })) return;
    try {
      await clearAll();
      projectStore.patch({ profiles: [defaultProfile()] });
      await createProject();
      await flushSave();
      toast(tr('settings.cleared'));
    } catch (e) { toast(tr('toast.failed', { why: e instanceof Error ? e.message : String(e) }), true); }
  };
  return (
    <>
      <p data-testid="settings-usage">{usage ?? t('settings.storageUnknown')}</p>
      <p className="hint">{t('settings.privacy')}</p>
      <div><button type="button" className="btn danger" onClick={() => void wipe()} data-testid="settings-clear"><Icon name="trash" size={16} />{t('settings.clear')}</button></div>
    </>
  );
}

function General() {
  const { t } = useT();
  const guided = useStore(uiStore, s => s.guided);
  return (
    <>
      <WorkspaceOptions />
      <Check label={t('settings.guide')} checked={!guided} onChange={v => { uiStore.patch({ guided: !v }); savePrefs(); }} testId="settings-guide" />
    </>
  );
}

function Fonts() {
  const { t } = useT();
  return (
    <>
      <TextOptions />
      <div className="btn-row">
        <button type="button" className="btn" onClick={openFontStudio} data-testid="settings-font-studio"><Icon name="text" size={16} />{t('fs.title')}</button>
        <LocalFontsButton testId="settings-font-local" />
      </div>
    </>
  );
}

type SettingsCat = 'general' | 'page' | 'fonts' | 'production' | 'customize' | 'storage';
const SETTINGS: { id: SettingsCat; icon: IconName; label: Key; body: () => ReactNode }[] = [
  { id: 'general', icon: 'gear', label: 'settings.cat.general', body: () => <General /> },
  { id: 'page', icon: 'grid', label: 'opts.cat.page', body: () => <PageOptions /> },
  { id: 'fonts', icon: 'text', label: 'settings.cat.fonts', body: () => <Fonts /> },
  { id: 'production', icon: 'machine', label: 'settings.cat.production', body: () => <ProductionOptions /> },
  { id: 'customize', icon: 'keyboard', label: 'settings.cat.customize', body: () => <CustomizeOptions inSettings /> },
  { id: 'storage', icon: 'trash', label: 'settings.storage', body: () => <Storage /> }
];

/** App settings in categories, the same settings (and the same fields) as Design's Options window. */
export function SettingsPage() {
  const { t } = useT();
  const [cat, setCat] = useState<SettingsCat>('general');
  const on = SETTINGS.find(c => c.id === cat) ?? SETTINGS[0];
  return (
    <div className="page settings-page" data-testid="settings">
      <header className="page-head">
        <h1>{t('settings.title')}</h1>
        <p>{t('settings.sub')}</p>
      </header>
      <div className="panel-box opts">
        <nav className="opts-cats" aria-label={t('settings.title')} data-scroll-strip>
          {SETTINGS.map(c => (
            <button key={c.id} type="button" className={cat === c.id ? 'on' : ''} aria-current={cat === c.id ? 'page' : undefined} onClick={() => setCat(c.id)} data-testid={`settings-cat-${c.id}`}>
              <Icon name={c.icon} size={16} />{t(c.label)}
            </button>
          ))}
        </nav>
        <section className="opts-body" aria-label={t(on.label)}>
          <h2 className="opts-head">{t(on.label)}</h2>
          {on.body()}
        </section>
      </div>
    </div>
  );
}

const TOOL_MODALS: Record<ToolModal, () => ReactNode> = {
  import: () => <ImportModal />, text: () => <TextModal />, nest: () => <NestModal />, toolpath: () => <ToolpathModal />,
  machine: () => <MachineModal />, gcode: () => <GcodeModal />, export: () => <ExportModal />
};

/** The one modal on screen, if any; opening another replaces it, so modals never stack. */
export function Dialogs() {
  const dialog = useStore(uiStore, s => s.dialog);
  if (dialog === 'help') return <HelpDialog />;
  if (!dialog) return null;
  // The key remounts the modal when one tool hands over to another, so each starts its own session.
  if ('tool' in dialog) return <Fragment key={dialog.tool}>{TOOL_MODALS[dialog.tool]()}</Fragment>;
  if ('design' in dialog) return <DesignDialogs key={dialog.design} which={dialog.design} />;
  return <ReportDialog designId={dialog.report} />;
}
