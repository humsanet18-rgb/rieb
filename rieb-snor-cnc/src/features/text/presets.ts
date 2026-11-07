import { MAX_HEIGHT, MIN_HEIGHT } from './text-store';

export type TextAlign = 'left' | 'center' | 'right';

/** A named look for a row of text. Styles are kept on this device; the text typed with them never is. */
export interface TextPreset {
  id: string; name: string; fontId: string; refGlyph: string; refHeight: number; align: TextAlign; lineGap: number;
}

export const MAX_PRESETS = 6, MAX_PRESET_NAME = 40, MAX_LINE_GAP = 1000;

const KEY = 'rieb-snor.text-presets';

export const defaultPresets = (): TextPreset[] => [
  { id: 'heading', name: 'ចំណងជើង / Heading', fontId: 'moul-400', refGlyph: 'ក', refHeight: 200, align: 'center', lineGap: 20 },
  { id: 'subtitle', name: 'អក្សររង / Subtitle', fontId: 'battambang-700', refGlyph: 'ក', refHeight: 120, align: 'center', lineGap: 20 },
  { id: 'small', name: 'អក្សរតូច / Small', fontId: 'battambang-400', refGlyph: 'ក', refHeight: 60, align: 'center', lineGap: 15 }
];

export const validGlyph = (glyph: string): boolean => { const n = [...glyph.trim()].length; return n >= 1 && n <= 4; };
export const validPresetName = (name: string): boolean => { const v = name.trim(); return v.length > 0 && v.length <= MAX_PRESET_NAME; };

/**
 * Whether a value is a usable style. The font only has to be named: a font that is not on this computer now is shown
 * as missing on the style, never replaced by another.
 */
export function validPreset(v: unknown): v is TextPreset {
  const p = v as Partial<TextPreset> | null;
  return !!p && typeof p.id === 'string' && !!p.id
    && typeof p.name === 'string' && validPresetName(p.name)
    && typeof p.fontId === 'string' && !!p.fontId
    && typeof p.refGlyph === 'string' && validGlyph(p.refGlyph)
    && typeof p.refHeight === 'number' && p.refHeight >= MIN_HEIGHT && p.refHeight <= MAX_HEIGHT
    && (p.align === 'left' || p.align === 'center' || p.align === 'right')
    && typeof p.lineGap === 'number' && p.lineGap >= 0 && p.lineGap <= MAX_LINE_GAP;
}

/** The styles in a stored value: bad entries are dropped, and with none left the defaults come back. */
export function parsePresets(raw: string | null): TextPreset[] {
  let list: unknown;
  try { list = JSON.parse(raw ?? 'null'); } catch { return defaultPresets(); }
  if (!Array.isArray(list)) return defaultPresets();
  const seen = new Set<string>(), out: TextPreset[] = [];
  for (const v of list) {
    if (!validPreset(v) || seen.has(v.id) || out.length === MAX_PRESETS) continue;
    seen.add(v.id);
    // Only the known fields, so nothing else stored under this key is ever carried along.
    const { id, name, fontId, refGlyph, refHeight, align, lineGap } = v;
    out.push({ id, name, fontId, refGlyph, refHeight, align, lineGap });
  }
  return out.length ? out : defaultPresets();
}

export function readPresets(): TextPreset[] {
  try { return parsePresets(localStorage.getItem(KEY)); } catch { return defaultPresets(); }
}

export function writePresets(list: TextPreset[]): void {
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* styles still work for this session */ }
}
