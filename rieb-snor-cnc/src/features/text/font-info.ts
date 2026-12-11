import { outlineFont } from './outline-fonts';
import { BUNDLED_FONTS, type FontChoice } from './render';

/** A rough style group, from the font's name, to narrow a long list. It is a guide, not a property of the font. */
export type FontCategory = 'text' | 'title' | 'hand';

const TITLE = /moul|muol|koulen|bokor|metal|bayon|taprom|angkor|chenla|dangrek|kangrey|preah ?vihear|oureang|tlok|timbre|sithi|nida|kdam|black/i;
const HAND = /hand|pen|brush|writ|lazy|savuth|surin|chantrea|teu|freehand|fasthand/i;

/** English letters and digits, for fonts used to cut English text. */
const LATIN = [...range(0x41, 0x5a), ...range(0x61, 0x7a), ...range(0x30, 0x39)];

export const fontCategory = (f: FontChoice): FontCategory => (HAND.test(f.label) ? 'hand' : TITLE.test(f.label) ? 'title' : 'text');

/**
 * The bundled English font that sets English letters a Khmer font does not have, close to its weight: many Khmer
 * fonts (Moul, Battambang and others) have no English letters at all. English fonts need none.
 */
export function fallbackFont(f: FontChoice): FontChoice | undefined {
  if (f.script === 'latin') return undefined;
  const id = fontCategory(f) === 'title' || /black|heavy/i.test(f.label) ? 'en-roboto-black' : /bold/i.test(f.label) ? 'en-roboto-bold' : 'en-roboto';
  return BUNDLED_FONTS.find(x => x.id === id);
}

/** The Khmer letters a cutting font needs: consonants, independent vowels used daily, the subscript sign, vowel signs and digits. */
const NEEDED = [
  ...range(0x1780, 0x17a2), // ក … អ
  0x17a5, 0x17a7, 0x17aa, 0x17ab, 0x17ac, 0x17af, 0x17b1, 0x17b3, // ឥ ឧ ឪ ឫ ឬ ឯ ឱ ឳ
  ...range(0x17b6, 0x17c5), // ា … ៅ
  0x17c6, 0x17c7, 0x17c9, 0x17ca, 0x17cb, 0x17cc, 0x17cd, 0x17d0, 0x17d2, // ំ ះ ៉ ៊ ់ ៌ ៍ ័ ្
  ...range(0x17e0, 0x17e9) // ០ … ៩
];

function range(a: number, b: number): number[] {
  return Array.from({ length: b - a + 1 }, (_, i) => a + i);
}

export interface KhmerCheck {
  /** Code points checked, and the ones the font does not have. */
  total: number;
  missing: string[];
}

/**
 * Which needed Khmer characters the font's own file lacks. Fonts without a readable file (traced by name) cannot be
 * checked this way and give null.
 */
export async function checkKhmer(f: FontChoice): Promise<KhmerCheck | null> {
  return (await checkLetters(f))?.khmer ?? null;
}

/** The needed Khmer letters and the English letters and digits the font's own file lacks; null as for checkKhmer. */
export async function checkLetters(f: FontChoice): Promise<{ khmer: KhmerCheck; latin: KhmerCheck } | null> {
  let font;
  try { font = await outlineFont(f); } catch { return null; }
  const check = (cps: number[]): KhmerCheck => ({ total: cps.length, missing: cps.filter(cp => !font.has(cp)).map(cp => String.fromCodePoint(cp)) });
  return { khmer: check(NEEDED), latin: check(LATIN) };
}
