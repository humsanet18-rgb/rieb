import { Store } from '../../stores/store';
import { markRecent } from './font-prefs';
import {
  BUNDLED_FONTS, DEFAULT_FONT_ID, findLocalFonts, findSystemFonts, glyphAfterFontChange, loadFontFile, localFontsPermission, TextRenderError, uploadedBytes,
  type FontChoice, type TextRenderCode
} from './render';

export const MAX_CHARS = 300, MIN_HEIGHT = 5, MAX_HEIGHT = 1000, MIN_TRACKING = -50, MAX_TRACKING = 500;

/** The text and settings of the Text tool and Quick Job. The Khmer text window keeps its own rows in `batch-store`. */
export interface TextDraft {
  text: string; fontId: string; refGlyph: string; refHeight: number; align: 'left' | 'center' | 'right'; lineGap: number;
  /** Extra space between letters, mm. */
  tracking: number;
  /** Join overlapping parts into clean cutting outlines when converting. */
  join: boolean;
}

export interface TextState extends TextDraft {
  fonts: FontChoice[];
  fontsScanned: boolean;
  /** Reading this computer's fonts through the browser: not offered, not asked yet, being read, done, or refused. */
  localFonts: 'unsupported' | 'ask' | 'loading' | 'done' | 'denied';
  /** Why a font could not be loaded. */
  error: TextRenderCode | null;
}

/** The font, letter and spacing choices; a preference, kept on this device. Typed text is never stored. */
const SETTINGS = 'rieb-snor.text-settings';
/** The old draft also held the typed text, which is how old text kept coming back. It is removed on the first start. */
const OLD_DRAFT = 'rieb-snor.text';
/** Settings saved before Rieb CNC Khmer existed keep their sizes but start on the new default font. */
const SETTINGS_VERSION = 2;

function readSettings(): Partial<TextDraft> & { v?: number; migrated?: boolean } {
  try {
    const old = localStorage.getItem(OLD_DRAFT);
    localStorage.removeItem(OLD_DRAFT);
    return { ...JSON.parse(localStorage.getItem(SETTINGS) ?? old ?? '{}'), migrated: old !== null };
  } catch { return {}; }
}
const saved = readSettings();

export const textStore = new Store<TextState>({
  text: '',
  fontId: saved.v !== SETTINGS_VERSION ? DEFAULT_FONT_ID
    : typeof saved.fontId === 'string' && /^(system|local)-/.test(saved.fontId) ? saved.fontId : BUNDLED_FONTS.some(f => f.id === saved.fontId) ? saved.fontId! : DEFAULT_FONT_ID,
  refGlyph: typeof saved.refGlyph === 'string' && saved.refGlyph.trim() ? saved.refGlyph : 'ក',
  refHeight: typeof saved.refHeight === 'number' && saved.refHeight >= MIN_HEIGHT && saved.refHeight <= MAX_HEIGHT ? saved.refHeight : 120,
  align: saved.align === 'left' || saved.align === 'right' ? saved.align : 'center',
  lineGap: typeof saved.lineGap === 'number' && saved.lineGap >= 0 ? saved.lineGap : 20,
  tracking: typeof saved.tracking === 'number' && saved.tracking >= MIN_TRACKING && saved.tracking <= MAX_TRACKING ? saved.tracking : 0,
  join: saved.join !== false,
  fonts: BUNDLED_FONTS, fontsScanned: false, localFonts: 'unsupported', error: null
});

export const inputKey = (s: TextDraft): string => JSON.stringify([s.text, s.fontId, s.refGlyph, s.refHeight, s.align, s.lineGap, s.tracking, s.join]);
export const fontOf = (s: TextState): FontChoice | undefined => s.fonts.find(f => f.id === s.fontId);

export type TextProblem = 'empty' | 'long' | 'font' | 'height' | 'glyph';
/** What stops a step, if anything. */
export function textProblems(s: TextState): { text: TextProblem | null; settings: TextProblem | null } {
  const text = !s.text.trim() ? 'empty' : s.text.length > MAX_CHARS ? 'long' : null;
  const glyph = [...s.refGlyph.trim()];
  const settings = !fontOf(s) ? 'font' : !(s.refHeight >= MIN_HEIGHT && s.refHeight <= MAX_HEIGHT) ? 'height' : !glyph.length || glyph.length > 4 ? 'glyph' : null;
  return { text, settings };
}

function saveSettings(): void {
  const { fontId, refGlyph, refHeight, align, lineGap, tracking, join } = textStore.get();
  try { localStorage.setItem(SETTINGS, JSON.stringify({ v: SETTINGS_VERSION, fontId, refGlyph, refHeight, align, lineGap, tracking, join })); } catch { /* the settings are only a convenience */ }
}
// The settings of the old draft stay; the draft and its text are gone.
if (saved.migrated) saveSettings();

export function editText(part: Partial<TextDraft>): void {
  const s = textStore.get();
  if (part.fontId && part.fontId !== s.fontId) {
    markRecent(part.fontId);
    // An English font measures H, not ក; the reference letter follows the font unless one is given with it.
    if (part.refGlyph === undefined) {
      const glyph = glyphAfterFontChange(fontOf(s), s.fonts.find(f => f.id === part.fontId), s.refGlyph);
      if (glyph !== s.refGlyph) part = { ...part, refGlyph: glyph };
    }
  }
  textStore.patch({ ...part, error: null });
  saveSettings();
}

/** Another document was opened: the typed text belongs to the previous one. The font, reference letter, height and spacing are preferences and stay. */
export function resetTextForDocument(): void {
  textStore.patch({ text: '', error: null });
}

/** Bundled, then this computer's fonts (exact when read through the browser, else by name), then loaded files. */
function setFonts(system: FontChoice[], local: FontChoice[]): void {
  // A font read from the computer replaces the same font offered by name only.
  const named = system.filter(f => !local.some(l => l.label === f.label || l.label.startsWith(`${f.label} `)));
  const uploaded = textStore.get().fonts.filter(f => f.source === 'file');
  textStore.patch({ fonts: [...BUNDLED_FONTS, ...local, ...named, ...uploaded] });
}

let system: FontChoice[] = [];

export function scanFonts(): void {
  if (textStore.get().fontsScanned) return;
  system = findSystemFonts();
  textStore.patch({ fontsScanned: true });
  setFonts(system, []);
  void (async () => {
    const state = await localFontsPermission();
    textStore.patch({ localFonts: state === 'unsupported' ? 'unsupported' : state === 'denied' ? 'denied' : 'ask' });
    // Allowed before: list them straight away, so a font chosen last time is found again.
    if (state === 'granted') await readLocalFonts();
    if (!fontOf(textStore.get())) editText({ fontId: DEFAULT_FONT_ID });
  })();
}

/** Reads the Khmer and English fonts installed on this computer. The browser asks the person the first time; call it from a click. */
export async function readLocalFonts(): Promise<void> {
  if (textStore.get().localFonts === 'loading') return;
  textStore.patch({ localFonts: 'loading' });
  try {
    const local = await findLocalFonts();
    setFonts(system, local);
    textStore.patch({ localFonts: 'done' });
  } catch {
    // Refused, or blocked by the browser's settings.
    textStore.patch({ localFonts: 'denied' });
  }
}

/** Takes a font loaded from a file off the list for this session. Bundled and installed fonts cannot be removed here. */
export function removeFont(id: string): void {
  const s = textStore.get(), f = s.fonts.find(x => x.id === id);
  if (!f || f.source !== 'file') return;
  uploadedBytes.delete(id);
  textStore.patch({ fonts: s.fonts.filter(x => x.id !== id) });
  if (s.fontId === id) editText({ fontId: DEFAULT_FONT_ID });
}

/** Adds a font file to the list for this session. Returns it, or null with the reason in `error`. */
export async function loadFont(file: File): Promise<FontChoice | null> {
  try {
    const font = await loadFontFile(file);
    // The same file a second time is the font already listed.
    const fonts = textStore.get().fonts;
    textStore.patch({ fonts: fonts.some(f => f.id === font.id) ? fonts : [...fonts, font], error: null });
    return font;
  } catch (e) {
    textStore.patch({ error: e instanceof TextRenderError ? e.code : 'font-bad' });
    return null;
  }
}

export async function addFontFile(file: File): Promise<void> {
  const font = await loadFont(file);
  if (font) editText({ fontId: font.id });
}
