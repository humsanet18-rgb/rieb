import { useMemo } from 'react';
import { tr, useT, type Key } from '../../app/i18n';
import { Icon, type IconName } from '../../components/icons';
import { checkDocument, closeOpenPaths, issueCount } from '../../engines/vector-engine/checks';
import { cleanItems, joinItems } from '../../engines/vector-engine/document';
import { projectStore } from '../../stores/project-store';
import { useStore } from '../../stores/store';
import { toast } from '../../stores/ui-store';
import { docOf, editDoc } from './actions';
import { designStore } from './design-store';
import { openPanel } from './panels';
import { CmdButton } from './ToolPanels';

export function openCheck(): void { openPanel('check'); }
const closeCheck = () => designStore.patch({ panel: null });
const select = (ids: string[]) => designStore.patch({ selected: ids, fit: 'selection' });

function Row({ icon, title, body, n, ids, fix, fixLabel, testId }: {
  icon: IconName; title: Key; body: Key; n: number; ids: string[]; fix: () => void; fixLabel: Key; testId: string;
}) {
  const { t } = useT();
  return (
    <li className="check-row bad" data-testid={testId}>
      <Icon name={icon} size={18} />
      <div>
        <b>{t(title, { n })}</b>
        <small>{t(body)}</small>
        <div className="btn-row">
          <button type="button" className="btn small" onClick={() => select(ids)} data-testid={`${testId}-select`}>{t('chk.select')}</button>
          <button type="button" className="btn small primary" onClick={fix} data-testid={`${testId}-fix`}>{t(fixLabel)}</button>
        </div>
      </div>
    </li>
  );
}

/**
 * Before cutting: open lines, tiny pieces, outlines drawn twice and letters that overlap, found on the page as it is
 * now, each with the fix that clears it. Every fix is one undo step and changes only the objects listed.
 */
export function CheckPanel() {
  const { t } = useT();
  const doc = useStore(projectStore, s => docOf(s.project));
  const r = useMemo(() => checkDocument(doc), [doc]);
  const n = issueCount(r);
  const join = (groups: string[][]) => {
    editDoc(d => groups.reduce((x, g) => joinItems(x, g, tr('design.joined.name')).doc, d));
    toast(tr('chk.joined', { n: groups.length }));
  };
  return (
    <div className="props-body" data-testid="check-panel">
      <p className="hint">{t('chk.sub', { n: r.items })}</p>
      {!r.items ? <p className="empty-note">{t('chk.empty')}</p> : !n ? (
        <p className="notice ok" data-testid="check-ok"><Icon name="check" size={16} /> {t('chk.ok')}</p>
      ) : (
        <ul className="check-list">
          {r.open.length > 0 && <Row icon="line" title="chk.open" body="chk.open.body" n={r.open.length} ids={r.open} testId="chk-open" fixLabel="chk.open.fix"
            fix={() => editDoc(d => closeOpenPaths(d, r.open))} />}
          {(r.tiny.length > 0 || r.duplicate.length > 0) && <Row icon="clean" title="chk.tiny" body="chk.tiny.body" n={new Set([...r.tiny, ...r.duplicate]).size}
            ids={[...new Set([...r.tiny, ...r.duplicate])]} testId="chk-tiny" fixLabel="design.cmd.clean"
            fix={() => editDoc(d => cleanItems(d, [...new Set([...r.tiny, ...r.duplicate])]).doc)} />}
          {r.overlap.length > 0 && <Row icon="weld" title="chk.overlap" body="chk.overlap.body" n={r.overlap.length} ids={r.overlap.flat()} testId="chk-overlap"
            fixLabel="chk.overlap.fix" fix={() => join(r.overlap)} />}
        </ul>
      )}
      <p className="hint small">{t('chk.note')}</p>
      <div className="btn-row">
        <CmdButton id="cnc.send" primary testId="chk-send" label="tt.addToNesting" />
        <button type="button" className="btn" onClick={closeCheck} data-testid="chk-close">{t('common.close')}</button>
      </div>
    </div>
  );
}
