import { useEffect, useMemo } from 'react';
import { useT } from '../../app/i18n';
import { LengthField, useLength } from '../../app/units';
import { Icon } from '../../components/icons';
import { Check, SelectField } from '../../components/ui';
import { ARRANGE_DEFAULTS, arrangeLetters, type ArrangeOptions } from '../../engines/vector-engine/arrange';
import { editable, findTop, worldPaths } from '../../engines/vector-engine/document';
import { pathData } from '../../engines/vector-engine/path';
import { projectStore } from '../../stores/project-store';
import { Store, useStore } from '../../stores/store';
import { docOf, editDoc } from './actions';
import { designStore } from './design-store';
import { openPanel } from './panels';

const KEY = 'rieb-snor.arrange';

function read(): ArrangeOptions {
  try {
    const v = { ...ARRANGE_DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') } as ArrangeOptions;
    const n = (x: unknown, d: number) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? x : d);
    return {
      height: v.height === null ? null : n(v.height, 100) || null, colGap: n(v.colGap, 10), rowGap: n(v.rowGap, 10), maxWidth: n(v.maxWidth, 1000) || 1000,
      align: (['top', 'middle', 'bottom'] as const).includes(v.align) ? v.align : 'bottom', order: v.order === 'document' ? 'document' : 'reading'
    };
  } catch { return ARRANGE_DEFAULTS; }
}

/** The arrangement settings, and the preview outlines the canvas draws while the panel is open. */
export const arrangeStore = new Store<{ options: ArrangeOptions; ghost: string | null }>({ options: read(), ghost: null });

function setOptions(part: Partial<ArrangeOptions>): void {
  const options = { ...arrangeStore.get().options, ...part };
  arrangeStore.patch({ options });
  try { localStorage.setItem(KEY, JSON.stringify(options)); } catch { /* a convenience only */ }
}

export function openArrange(): void { openPanel('arrange'); }
const closeArrange = () => { designStore.patch({ panel: null }); arrangeStore.patch({ ghost: null }); };

/** The selected objects, or every object on the page when nothing is selected. */
function targets(): string[] {
  const doc = docOf(projectStore.get().project), sel = editable(doc, designStore.get().selected);
  return sel.length ? sel : editable(doc, doc.layers.flatMap(l => l.items.map(i => i.id)));
}

/**
 * Arrange letters: equal height, gaps, row width and alignment, previewed on the canvas as outlines before anything
 * changes. Apply is one undo step.
 */
export function ArrangePanel() {
  const { t } = useT();
  const L = useLength();
  const o = useStore(arrangeStore, s => s.options);
  const doc = useStore(projectStore, s => docOf(s.project));
  const selected = useStore(designStore, s => s.selected);
  const ids = useMemo(() => targets(), [doc, selected]);
  const result = useMemo(() => (ids.length ? arrangeLetters(doc, ids, o) : null), [doc, ids, o]);
  // The arranged outlines, drawn by the canvas as a dashed preview.
  useEffect(() => {
    if (!result) { arrangeStore.patch({ ghost: null }); return; }
    const d = ids.map(id => findTop(result.doc, id)?.item).flatMap(item => (item ? worldPaths(item).map(w => pathData(w.subpaths)) : [])).join('');
    arrangeStore.patch({ ghost: d });
  }, [result, ids]);
  useEffect(() => () => arrangeStore.patch({ ghost: null }), []);
  const apply = () => {
    const now = targets();
    if (!now.length) return;
    editDoc(d => arrangeLetters(d, now, arrangeStore.get().options).doc);
    closeArrange();
  };
  return (
    <div className="props-body" data-testid="arrange-panel">
      <p className="hint">{t(selected.length ? 'ar.hintSel' : 'ar.hintAll', { n: ids.length })}</p>
      <div className="fields">
        <div className="wide">
          <Check label={t('ar.equal')} checked={o.height !== null} onChange={on => setOptions({ height: on ? 100 : null })} testId="ar-equal" />
        </div>
        {o.height !== null && <LengthField label={t('ar.height')} value={o.height} min={1} max={10000} testId="ar-height" onChange={v => v !== null && v > 0 && setOptions({ height: v })} />}
        <LengthField label={t('ar.colGap')} value={o.colGap} min={0} max={10000} testId="ar-colgap" onChange={v => v !== null && setOptions({ colGap: v })} />
        <LengthField label={t('ar.rowGap')} value={o.rowGap} min={0} max={10000} testId="ar-rowgap" onChange={v => v !== null && setOptions({ rowGap: v })} />
        <LengthField label={t('ar.maxWidth')} value={o.maxWidth} min={1} max={100000} testId="ar-maxwidth" onChange={v => v !== null && v > 0 && setOptions({ maxWidth: v })} />
        <div className="field">
          <span className="label-row"><span>&nbsp;</span></span>
          <button type="button" className="btn small" onClick={() => setOptions({ maxWidth: doc.page.w })} data-testid="ar-pagewidth"><Icon name="ruler" size={16} />{t('ar.pageWidth')}</button>
        </div>
        <SelectField label={t('ar.align')} value={o.align} testId="ar-align" onChange={align => setOptions({ align })} wide={false}
          options={[{ value: 'bottom', label: t('ar.align.bottom') }, { value: 'middle', label: t('ar.align.middle') }, { value: 'top', label: t('ar.align.top') }]} />
        <SelectField label={t('ar.order')} value={o.order} testId="ar-order" onChange={order => setOptions({ order })} wide={false}
          options={[{ value: 'reading', label: t('ar.order.reading') }, { value: 'document', label: t('ar.order.document') }]} />
      </div>
      <p className="hint small">{t('ar.groupHint')}</p>
      {result && result.rows > 0 && (
        <p className="ar-result" data-testid="ar-result">
          <Icon name="rows" size={16} />{t('ar.result', { n: ids.length, rows: result.rows, w: L.fmt(result.width), h: L.show(result.height) })}
        </p>
      )}
      <div className="btn-row">
        <button type="button" className="btn primary" disabled={!result || !result.rows} onClick={apply} data-testid="ar-apply"><Icon name="check" size={16} />{t('ar.apply')}</button>
        <button type="button" className="btn" onClick={closeArrange} data-testid="ar-cancel">{t('ar.cancel')}</button>
      </div>
    </div>
  );
}
