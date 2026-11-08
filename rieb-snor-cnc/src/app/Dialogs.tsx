import { Fragment, lazy, Suspense, useEffect, type ReactNode } from 'react';
import { Icon } from '../components/icons';
import { Dialog } from '../components/ui';
import { Modal } from '../components/modal';
import { ReportDialog } from '../features/svg-import/ReportDialog';
import { ImportModal } from '../features/svg-import/ImportModal';
import { TextModal } from '../features/text/TextModal';
import { NestModal } from '../features/nesting/NestModal';
import { ToolpathModal } from '../features/cutting-path/ToolpathModal';
import { MachineModal } from '../features/machine-settings/MachineModal';
import { GcodeModal } from '../features/export/GcodeModal';
import { ExportModal } from '../features/export/ExportModal';
import { DesignDialogs } from '../features/design/DesignDialogs';
import { OpenDialog } from '../features/projects/OpenDialog';
import { useStore } from '../stores/store';
import { toast, uiStore, type ToolModal } from '../stores/ui-store';
import { tr, useT } from './i18n';

const close = () => uiStore.patch({ dialog: null });

/** Shown when the audit's code could not be fetched (offline before it was ever cached, or a deploy replaced it). */
function AuditUnavailable() {
  useEffect(() => { toast(tr('audit.loadFailed'), true); close(); }, []);
  return null;
}
/**
 * The window opens at once while the audit's code loads, so the click is answered and closing it in the meantime works:
 * once the window is closed, the loaded dashboard has nowhere to appear.
 */
function AuditLoading() {
  const { t } = useT();
  return (
    <Modal size="workspace" title={t('audit.title')} subtitle={t('audit.sub')} icon="audit" testId="audit-loading" onClose={close}>
      <p className="progress-note audit" role="status">{t('audit.loading')}</p>
    </Modal>
  );
}
/** The System audit is loaded only when it is opened, so it adds nothing to starting the app. */
const AuditDashboard = lazy<() => ReactNode>(() => import('../features/audit/AuditDashboard')
  .then(m => ({ default: m.AuditDashboard }), () => ({ default: AuditUnavailable })));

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

/** What the app is, and the safety rule that comes with it. */
function AboutDialog() {
  const { t } = useT();
  return (
    <Dialog title={t('cmd.about')} onClose={close}>
      <div className="about" data-testid="about">
        <img src={`${import.meta.env.BASE_URL}icon-192.png`} width="64" height="64" alt="" />
        <div>
          <h3>{t('app.name')}</h3>
          <p>{t('about.body')}</p>
        </div>
      </div>
      <p className="notice warn"><Icon name="warn" size={16} /> {t('about.safety')}</p>
    </Dialog>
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
  if ('app' in dialog) {
    if (dialog.app === 'open' || dialog.app === 'trash') return <OpenDialog key={dialog.app} initial={dialog.app === 'trash' ? 'trash' : 'projects'} />;
    return dialog.app === 'audit' ? <Suspense fallback={<AuditLoading />}><AuditDashboard /></Suspense> : <AboutDialog />;
  }
  return <ReportDialog designId={dialog.report} />;
}
