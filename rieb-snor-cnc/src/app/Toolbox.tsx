import { Fragment } from 'react';
import { Icon, type IconName } from '../components/icons';
import { useStore } from '../stores/store';
import { uiStore, type CanvasTool, type View } from '../stores/ui-store';
import { Slot, SLOT_BREAKS, TOOL_SLOTS } from '../features/design/Toolbars';
import { useT, type Key } from './i18n';

/** A Nest & Cut canvas tool. */
function CutTool({ tool, icon, label, keys }: { tool: CanvasTool; icon: IconName; label: Key; keys: string }) {
  const { t } = useT();
  const on = useStore(uiStore, s => s.tool === tool);
  return (
    <div className="tool-slot">
      <button type="button" className={'tool-btn' + (on ? ' on' : '')} aria-pressed={on} aria-label={t(label)} data-tip={t(label)} data-keys={keys}
        onClick={() => uiStore.patch({ tool })} data-testid={`tool-${tool}`}>
        <Icon name={icon} />
      </button>
    </div>
  );
}

/**
 * The toolbox on the left: one column of tools. The Design view has the drawing tools in CorelDRAW's order; Nest & Cut
 * has selecting pieces and panning the sheet. On phones it runs along the bottom of the screen.
 */
export function Toolbox({ view }: { view: View }) {
  const { t } = useT();
  return (
    <nav className="toolbox" aria-label={t('shell.toolbox')} aria-orientation="vertical" data-view={view} data-scroll-strip data-testid="toolbox">
      {view === 'design'
        ? TOOL_SLOTS.map(s => (
          <Fragment key={s.id}>
            <Slot slot={s} testId={`slot-${s.id}`} />
            {SLOT_BREAKS.has(s.id) && <span className="tool-sep" aria-hidden="true" />}
          </Fragment>
        ))
        : <>
          <CutTool tool="select" icon="pointer" label="tool.select" keys="V" />
          <CutTool tool="pan" icon="hand" label="tool.pan" keys="H" />
        </>}
    </nav>
  );
}
