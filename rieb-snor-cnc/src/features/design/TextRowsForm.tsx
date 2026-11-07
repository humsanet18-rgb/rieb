import { useEffect } from 'react';
import { useT } from '../../app/i18n';
import { Icon } from '../../components/icons';
import { useStore } from '../../stores/store';
import { openModal } from '../../stores/ui-store';
import { batchStore, hasBlockingCheck, newJob, rowsReady, seedRows, stopConversion, typedViews } from '../text/batch-store';
import { PresetManager } from '../text/PresetManager';
import { ConvertProgress, RowList } from '../text/TextPanel';
import { scanFonts, textStore } from '../text/text-store';
import { convertRowsToCurves, refreshRowPreviews, textTool } from './text-tool';

/** The next thing to type: the first empty row, once any new rows are on screen. */
function focusFirstEmpty(): void {
  requestAnimationFrame(() => {
    const boxes = [...document.querySelectorAll<HTMLTextAreaElement>('.tt-panel .text-row textarea')];
    (boxes.find(b => !b.value) ?? boxes[0])?.focus();
  });
}

/** Several kinds of text in one job: a row for each, in its own style, live on the canvas and converted together. */
export function TextRowsForm() {
  const { t } = useT();
  const s = useStore(batchStore, x => x);
  const fonts = useStore(textStore, x => x.fonts);
  const focus = useStore(textTool, x => x.focus);
  useEffect(scanFonts, []);
  useEffect(seedRows, [s.job]);
  useEffect(() => {
    const id = setTimeout(() => void refreshRowPreviews(), 120);
    return () => clearTimeout(id);
  }, [s.rows, s.presets, fonts]);
  useEffect(() => { if (focus) focusFirstEmpty(); }, [focus]);

  const blocked = typedViews(s, fonts).some(v => v.result && hasBlockingCheck(v.result));
  const startOver = async () => { if (await newJob()) focusFirstEmpty(); };

  return (
    <>
      <p className="hint">{t('tt.rows.hint')}</p>
      <RowList prefix="tt" />
      <PresetManager />
      {blocked && <p className="notice bad" role="alert" data-testid="tt-rows-blocked">{t('text.addAll.blocked')}</p>}
      <button type="button" className="link" onClick={() => openModal('text')} data-testid="tt-rows-window">{t('tt.openWindow')}</button>
      <div className="props-actions">
        {s.busy ? (
          <>
            <ConvertProgress />
            <button type="button" className="btn block" onClick={stopConversion} data-testid="tt-rows-stop">{t('modal.stop')}</button>
          </>
        ) : (
          <button type="button" className="btn primary block" disabled={!rowsReady()} onClick={() => void convertRowsToCurves()} data-testid="tt-rows-convert">
            <Icon name="curves" size={16} />{t('tt.rows.convert')}
          </button>
        )}
        <button type="button" className="btn block" onClick={() => void startOver()} data-testid="tt-new-job"><Icon name="new" size={16} />{t('text.newJob')}</button>
      </div>
    </>
  );
}
