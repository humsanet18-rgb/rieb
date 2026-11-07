import { tr, useT } from '../../app/i18n';
import { Icon } from '../../components/icons';
import { Modal } from '../../components/modal';
import { useStore } from '../../stores/store';
import { closeModal } from '../../stores/ui-store';
import { batchStore, hasUnaddedResults, newJob, resetBatch, stopConversion } from './batch-store';
import { TextPanel } from './TextPanel';
import { TextStage } from './TextStage';

/** The next job starts by typing, once the question has gone and the new row is on screen. */
async function startNewJob(): Promise<void> {
  if (await newJob()) requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-testid="text-modal"] .text-row textarea')?.focus());
}

/**
 * Khmer text to foam outlines: many rows in one pass, each in its own style, beside a live stage. Rows stay while the
 * window is closed and opened again, but only in memory, and a new job or another document clears them.
 */
export function TextModal() {
  const { t } = useT();
  const busy = useStore(batchStore, s => s.busy);
  const newJobButton = (
    <button type="button" className="btn small" onClick={() => void startNewJob()} data-testid="text-new-job"><Icon name="new" size={16} />{t('text.newJob')}</button>
  );
  return (
    <Modal size="workspace" title={t('nav.section.text')} subtitle={t('sec.text.sub')} icon="text" testId="text-modal" headerExtra={newJobButton}
      onClose={closeModal} busy={busy ? tr('textm.busy') : null} onStop={stopConversion} dirty={hasUnaddedResults} onDiscard={resetBatch}>
      <div className="modal-split text-split">
        <section className="modal-side" aria-label={t('text.steps')}><TextPanel /></section>
        <div className="modal-main stage-host"><TextStage /></div>
      </div>
    </Modal>
  );
}
