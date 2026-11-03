import { NumberField } from '../components/ui';
import { useStore } from '../stores/store';
import { savePrefs, uiStore, type LengthUnit } from '../stores/ui-store';

/** mm per unit. Lengths are stored in mm everywhere; only what is typed and shown changes. */
export const UNIT_SCALE: Record<LengthUnit, number> = { mm: 1, cm: 10 };

export function setUnit(unit: LengthUnit): void {
  uiStore.patch({ unit });
  savePrefs();
}

export interface Length {
  unit: LengthUnit;
  /** mm per shown unit. */
  scale: number;
  /** A label written for mm, such as "Width (mm)", in the current unit. */
  label: (text: string) => string;
  /** A length in mm, as text in the current unit, with as many decimals as mm would have, plus one for cm. */
  fmt: (mm: number, digits?: number) => string;
  /** The same, followed by the unit. */
  show: (mm: number, digits?: number) => string;
}

export function lengthOf(unit: LengthUnit): Length {
  const scale = UNIT_SCALE[unit];
  const fmt = (mm: number, digits = 1) => (mm / scale).toFixed(unit === 'mm' ? digits : digits + 1);
  return { unit, scale, label: text => text.replace('(mm)', `(${unit})`), fmt, show: (mm, digits) => `${fmt(mm, digits)} ${unit}` };
}

export const useLength = (): Length => lengthOf(useStore(uiStore, s => s.unit));

/** The unit chooser, as on CorelDRAW's property bar. */
export function UnitSelect({ testId, label }: { testId: string; label: string }) {
  const unit = useStore(uiStore, s => s.unit);
  return (
    <select value={unit} onChange={e => setUnit(e.target.value as LengthUnit)} aria-label={label} title={label} data-testid={testId}>
      <option value="mm">mm</option><option value="cm">cm</option>
    </select>
  );
}

/**
 * A number field for a length. `value`, `min`, `max` and `step` are in mm, as stored; the person types in the
 * current unit, and the label's "(mm)" follows it.
 */
export function LengthField(props: Parameters<typeof NumberField>[0]) {
  const L = useLength();
  const { label, min, max, step = 1 } = props;
  return <NumberField {...props} label={L.label(label)} scale={L.scale} step={step / L.scale}
    min={min === undefined ? undefined : min / L.scale} max={max === undefined ? undefined : max / L.scale} />;
}
