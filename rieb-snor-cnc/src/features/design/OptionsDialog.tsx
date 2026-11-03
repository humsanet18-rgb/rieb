import { useState } from 'react';
import { useT, type Key } from '../../app/i18n';
import { Icon, type IconName } from '../../components/icons';
import { Modal } from '../../components/modal';
import { Check, NumberField, SelectField } from '../../components/ui';
import { projectStore } from '../../stores/project-store';
import { useStore } from '../../stores/store';
import { go, openModal, savePrefs, uiStore } from '../../stores/ui-store';
import { setSettings } from '../nesting/SheetPanel';
import { FontPicker, useTextFontStyle } from '../text/FontPicker';
import { editText, MAX_HEIGHT, MIN_HEIGHT, textStore } from '../text/text-store';
import { docOf, pageFromSheet, setPage } from './actions';
import { designStore, saveDesignPrefs, type DesignState } from './design-store';

type Category = 'workspace' | 'page' | 'text' | 'production' | 'customize';
const CATEGORIES: { id: Category; icon: IconName }[] = [
  { id: 'workspace', icon: 'panelLeft' }, { id: 'page', icon: 'grid' }, { id: 'text', icon: 'text' }, { id: 'production', icon: 'nest' }, { id: 'customize', icon: 'sliders' }
];

const close = () => uiStore.patch({ dialog: null });
const setDesign = (part: Partial<DesignState>) => { designStore.patch(part); saveDesignPrefs(); };

function Workspace() {
  const { t } = useT();
  const lang = useStore(uiStore, s => s.lang), theme = useStore(uiStore, s => s.theme);
  const d = useStore(designStore, s => s);
  return (
    <div className="fields">
      <SelectField label={t('settings.language')} value={lang} testId="opts-lang" onChange={v => { uiStore.patch({ lang: v }); savePrefs(); }}
        options={[{ value: 'km', label: 'ខ្មែរ' }, { value: 'en', label: 'English' }]} />
      <SelectField label={t('settings.theme')} value={theme} testId="opts-theme" onChange={v => { uiStore.patch({ theme: v }); savePrefs(); }}
        options={[{ value: 'light', label: t('nav.light') }, { value: 'dark', label: t('nav.dark') }]} />
      <SelectField label={t('design.mode')} value={d.mode} testId="opts-mode" onChange={mode => setDesign({ mode })}
        options={[{ value: 'beginner', label: t('design.mode.beginner') }, { value: 'advanced', label: t('design.mode.advanced') }]} />
      <div className="wide checks">
        <Check label={t('design.cmd.toolbox')} checked={d.toolbox} onChange={toolbox => setDesign({ toolbox })} testId="opts-toolbox" />
        <Check label={t('design.cmd.properties')} checked={d.props} onChange={props => setDesign({ props })} testId="opts-props" />
      </div>
    </div>
  );
}

function Page() {
  const { t } = useT();
  const page = useStore(projectStore, s => docOf(s.project).page);
  const sheet = useStore(projectStore, s => s.project.settings);
  const d = useStore(designStore, s => s);
  return (
    <div className="fields">
      <NumberField label={t('design.page.w')} value={page.w} min={1} max={100000} testId="opts-page-w" onChange={v => v !== null && setPage(v, page.h)} />
      <NumberField label={t('design.page.h')} value={page.h} min={1} max={100000} testId="opts-page-h" onChange={v => v !== null && setPage(page.w, v)} />
      <div className="wide">
        <button type="button" className="btn" disabled={page.w === sheet.sheetW && page.h === sheet.sheetH} onClick={pageFromSheet} data-testid="opts-page-sheet">
          <Icon name="ruler" size={16} />{t('design.page.fromSheet', { w: sheet.sheetW, h: sheet.sheetH })}
        </button>
      </div>
      <NumberField label={t('design.opt.grid')} value={d.gridMm} min={1} max={100} testId="opts-grid" onChange={v => v !== null && setDesign({ gridMm: v })} />
      <NumberField label={t('design.opt.nudge')} value={d.nudge} min={0} max={1000} testId="opts-nudge" onChange={v => v !== null && setDesign({ nudge: v })} />
      <div className="wide checks">
        <Check label={t('design.cmd.grid')} checked={d.grid} onChange={grid => setDesign({ grid })} testId="opts-show-grid" />
        <Check label={t('design.cmd.rulers')} checked={d.rulers} onChange={rulers => setDesign({ rulers })} testId="opts-rulers" />
        <Check label={t('design.cmd.snap')} checked={d.snap} onChange={snap => setDesign({ snap })} testId="opts-snap" />
      </div>
    </div>
  );
}

function Text() {
  const { t } = useT();
  const s = useStore(textStore, x => x);
  const fontStyle = useTextFontStyle();
  return (
    <div className="fields">
      <div className="field wide">
        <label htmlFor="opts-font">{t('tt.font')}</label>
        <FontPicker id="opts-font" testId="opts-font" />
      </div>
      <div className="field">
        <label htmlFor="opts-glyph">{t('tt.refGlyph')}</label>
        <input id="opts-glyph" type="text" className="glyph-input" style={fontStyle} value={s.refGlyph} maxLength={4} lang="km" onChange={e => editText({ refGlyph: e.target.value })} data-testid="opts-glyph" />
      </div>
      <NumberField label={t('tt.height')} value={s.refHeight} min={MIN_HEIGHT} max={MAX_HEIGHT} testId="opts-height" onChange={v => v !== null && editText({ refHeight: v })} />
      <NumberField label={t('tt.lineGap')} value={s.lineGap} min={0} max={1000} testId="opts-linegap" onChange={v => v !== null && editText({ lineGap: v })} />
      <div className="wide checks">
        <Check label={t('tt.join')} checked={s.join} onChange={join => editText({ join })} testId="opts-join" />
      </div>
      <p className="hint wide">{t('opts.textNote')}</p>
    </div>
  );
}

function Production() {
  const { t } = useT();
  const s = useStore(projectStore, st => st.project.settings);
  return (
    <div className="fields">
      <NumberField label={t('quick.sheetW')} value={s.sheetW} min={50} max={10000} testId="opts-sheet-w" onChange={v => v !== null && setSettings(x => ({ ...x, sheetW: v }))} />
      <NumberField label={t('quick.sheetH')} value={s.sheetH} min={50} max={10000} testId="opts-sheet-h" onChange={v => v !== null && setSettings(x => ({ ...x, sheetH: v }))} />
      <NumberField label={t('nest.gap')} value={s.gap} min={0} max={200} testId="opts-gap" onChange={v => v !== null && setSettings(x => ({ ...x, gap: v }))} />
      <NumberField label={t('opts.margin')} value={s.margin} min={0} max={500} testId="opts-margin" onChange={v => v !== null && setSettings(x => ({ ...x, margin: v }))} />
      <div className="wide btn-row">
        <button type="button" className="btn" onClick={() => { close(); requestAnimationFrame(() => openModal('machine')); }} data-testid="opts-machine"><Icon name="machine" size={16} />{t('quick.machineSettings')}</button>
        <button type="button" className="btn" onClick={() => { close(); requestAnimationFrame(() => openModal('nest')); }} data-testid="opts-nest"><Icon name="nest" size={16} />{t('dn.openWindow')}</button>
      </div>
    </div>
  );
}

function Customize() {
  const { t } = useT();
  const open = (dialog: 'customize' | 'shortcuts' | 'palette') => uiStore.patch({ dialog: { design: dialog } });
  return (
    <div className="opts-links">
      <button type="button" className="btn block" onClick={() => open('customize')} data-testid="opts-customize"><Icon name="sliders" size={16} />{t('design.cmd.customize')}</button>
      <button type="button" className="btn block" onClick={() => open('shortcuts')} data-testid="opts-shortcuts"><Icon name="keyboard" size={16} />{t('design.cmd.shortcuts')}</button>
      <button type="button" className="btn block" onClick={() => open('palette')}><Icon name="command" size={16} />{t('design.cmd.palette')}</button>
      <button type="button" className="btn block" onClick={() => { close(); go('settings'); }} data-testid="opts-app-settings"><Icon name="gear" size={16} />{t('opts.appSettings')}</button>
    </div>
  );
}

/**
 * Options, arranged like CorelDRAW's Options and Photoshop's Preferences: categories on the left, their settings on
 * the right. Every setting applies at once and is the same one the toolbars and panels change.
 */
export function OptionsDialog() {
  const { t } = useT();
  const [cat, setCat] = useState<Category>('workspace');
  return (
    <Modal size="center" wide title={t('opts.title')} icon="gear" testId="design-options" onClose={close}>
      <div className="opts">
        <nav className="opts-cats" aria-label={t('opts.title')}>
          {CATEGORIES.map(c => (
            <button key={c.id} type="button" className={cat === c.id ? 'on' : ''} aria-current={cat === c.id ? 'page' : undefined} onClick={() => setCat(c.id)} data-testid={`opts-cat-${c.id}`}>
              <Icon name={c.icon} size={16} />{t(`opts.cat.${c.id}` as Key)}
            </button>
          ))}
        </nav>
        <section className="opts-body" aria-label={t(`opts.cat.${cat}` as Key)}>
          <h3 className="opts-head">{t(`opts.cat.${cat}` as Key)}</h3>
          {cat === 'workspace' ? <Workspace /> : cat === 'page' ? <Page /> : cat === 'text' ? <Text /> : cat === 'production' ? <Production /> : <Customize />}
        </section>
      </div>
    </Modal>
  );
}
