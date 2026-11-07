import { useEffect, useState } from 'react';
import { setUnit } from '../../app/units';
import { tr, useT, type Key } from '../../app/i18n';
import { Icon, type IconName } from '../../components/icons';
import { Modal } from '../../components/modal';
import { Check, SelectField } from '../../components/ui';
import { clearAll } from '../../services/db';
import { ask } from '../../stores/confirm-store';
import { loadInto, projectStore } from '../../stores/project-store';
import { useStore } from '../../stores/store';
import { go, savePrefs, toast, togglePanel, uiStore, type LengthUnit } from '../../stores/ui-store';
import { defaultProfile, newProject } from '../nesting/model';
import { LocalFontsButton, openFontStudio } from '../text/FontPicker';
import { designStore, saveDesignPrefs, type DesignState } from './design-store';

/**
 * Options hold preferences: how the app looks and behaves, fonts, shortcuts and storage. Values of the document (page
 * size, grid, text, foam, machine) are not here; each has its one home in Properties, so there is never a second copy.
 */
type Category = 'workspace' | 'fonts' | 'customize' | 'storage';
const CATEGORIES: { id: Category; icon: IconName; label: Key }[] = [
  { id: 'workspace', icon: 'gear', label: 'settings.cat.general' }, { id: 'fonts', icon: 'font', label: 'settings.cat.fonts' },
  { id: 'customize', icon: 'keyboard', label: 'settings.cat.customize' }, { id: 'storage', icon: 'trash', label: 'settings.storage' }
];

const close = () => uiStore.patch({ dialog: null });
const setDesign = (part: Partial<DesignState>) => { designStore.patch(part); saveDesignPrefs(); };

/** Language, theme, units, beginner or advanced, and which parts of the workspace are shown. */
function WorkspaceOptions() {
  const { t } = useT();
  const lang = useStore(uiStore, s => s.lang), theme = useStore(uiStore, s => s.theme), unit = useStore(uiStore, s => s.unit);
  const d = useStore(designStore, s => s);
  const panel = useStore(uiStore, s => s.inspector), bottom = useStore(uiStore, s => s.bottom);
  return (
    <div className="fields">
      <SelectField label={t('settings.language')} value={lang} testId="opts-lang" onChange={v => { uiStore.patch({ lang: v }); savePrefs(); }}
        options={[{ value: 'km', label: 'ខ្មែរ' }, { value: 'en', label: 'English' }]} />
      <SelectField label={t('settings.theme')} value={theme} testId="opts-theme" onChange={v => { uiStore.patch({ theme: v }); savePrefs(); }}
        options={[{ value: 'light', label: t('nav.light') }, { value: 'dark', label: t('nav.dark') }]} />
      <div className="field wide">
        <label htmlFor="opts-unit">{t('units.label')}</label>
        <select id="opts-unit" value={unit} onChange={e => setUnit(e.target.value as LengthUnit)} data-testid="opts-unit">
          <option value="mm">{t('units.mm')}</option><option value="cm">{t('units.cm')}</option>
        </select>
        <small className="hint">{t('units.note')}</small>
      </div>
      <SelectField label={t('design.mode')} value={d.mode} testId="opts-mode" onChange={mode => setDesign({ mode })}
        options={[{ value: 'beginner', label: t('design.mode.beginner') }, { value: 'advanced', label: t('design.mode.advanced') }]} />
      <div className="wide checks">
        <Check label={t('cmd.props')} checked={panel} onChange={() => togglePanel()} testId="opts-props" />
        <Check label={t('cmd.standard')} checked={d.strip} onChange={strip => setDesign({ strip })} testId="opts-strip" />
        <Check label={t('cmd.simulation')} checked={bottom} onChange={v => { uiStore.patch({ bottom: v }); savePrefs(); }} testId="opts-bottom" />
      </div>
    </div>
  );
}

/** The fonts the Text tool can use: the Font Studio, and the fonts installed on this computer. */
function FontOptions() {
  const { t } = useT();
  return (
    <>
      <p className="hint">{t('opts.textNote')}</p>
      <div className="btn-row">
        <button type="button" className="btn" onClick={() => { close(); requestAnimationFrame(openFontStudio); }} data-testid="settings-font-studio"><Icon name="font" size={16} />{t('fs.title')}</button>
        <LocalFontsButton testId="settings-font-local" />
      </div>
    </>
  );
}

/** The Standard toolbar, shortcuts and the command search. */
function CustomizeOptions() {
  const { t } = useT();
  const open = (dialog: 'customize' | 'shortcuts' | 'palette') => uiStore.patch({ dialog: { design: dialog } });
  return (
    <div className="opts-links">
      <button type="button" className="btn block" onClick={() => open('customize')} data-testid="opts-customize"><Icon name="sliders" size={16} />{t('design.cmd.customize')}</button>
      <button type="button" className="btn block" onClick={() => open('shortcuts')} data-testid="opts-shortcuts"><Icon name="keyboard" size={16} />{t('design.cmd.shortcuts')}</button>
      <button type="button" className="btn block" onClick={() => open('palette')}><Icon name="command" size={16} />{t('design.cmd.palette')}</button>
    </div>
  );
}

const size = (b: number) => (b > 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${(b / 1e6).toFixed(1)} MB`);

/** How much this browser holds, and deleting everything after a confirmation. */
function StorageOptions() {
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
      // Nothing of the cleared documents may be written back, so the empty one is loaded without saving the old one.
      loadInto(newProject(tr('project.defaultName')), undefined, false);
      close();
      go('home');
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

/**
 * Options, arranged like CorelDRAW's Options and Photoshop's Preferences: categories on the left, their settings on
 * the right. Every setting applies at once.
 */
export function OptionsDialog() {
  const { t } = useT();
  const [cat, setCat] = useState<Category>('workspace');
  const on = CATEGORIES.find(c => c.id === cat)!;
  return (
    <Modal size="center" wide title={t('opts.title')} icon="gear" testId="design-options" onClose={close}>
      <div className="opts">
        <nav className="opts-cats" aria-label={t('opts.title')} data-scroll-strip>
          {CATEGORIES.map(c => (
            <button key={c.id} type="button" className={cat === c.id ? 'on' : ''} aria-current={cat === c.id ? 'page' : undefined} onClick={() => setCat(c.id)} data-testid={`opts-cat-${c.id}`}>
              <Icon name={c.icon} size={16} />{t(c.label)}
            </button>
          ))}
        </nav>
        <section className="opts-body" aria-label={t(on.label)}>
          <h3 className="opts-head">{t(on.label)}</h3>
          {cat === 'workspace' ? <WorkspaceOptions /> : cat === 'fonts' ? <FontOptions /> : cat === 'customize' ? <CustomizeOptions /> : <StorageOptions />}
        </section>
      </div>
    </Modal>
  );
}
