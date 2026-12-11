import { describe, expect, it } from 'vitest';
import { BUNDLED_FONTS, glyphAfterFontChange, glyphForFont, type FontChoice } from '../../src/features/text/render';

const khmer = BUNDLED_FONTS.find(f => f.id === 'moul-400')!;
const english = BUNDLED_FONTS.find(f => f.id === 'en-montserrat-bold')!;

describe('reference letter and font script', () => {
  it('lists the English fonts as English', () => {
    expect(english.script).toBe('latin');
    expect(khmer.script).toBeUndefined();
    expect(BUNDLED_FONTS.filter(f => f.script === 'latin').length).toBeGreaterThan(30);
  });

  it('measures H in an English font where the style says ក', () => {
    expect(glyphForFont(english, 'ក')).toBe('H');
    expect(glyphForFont(english, 'x')).toBe('x');
    expect(glyphForFont(khmer, 'ក')).toBe('ក');
    expect(glyphForFont(null, 'ក')).toBe('ក');
  });

  it('follows the font when it changes, and keeps a letter chosen on purpose', () => {
    expect(glyphAfterFontChange(khmer, english, 'ក')).toBe('H');
    expect(glyphAfterFontChange(english, khmer, 'H')).toBe('ក');
    expect(glyphAfterFontChange(english, khmer, 'O')).toBe('O');
    expect(glyphAfterFontChange(khmer, khmer, 'H')).toBe('H');
    expect(glyphAfterFontChange(khmer, undefined as FontChoice | undefined, 'ក')).toBe('ក');
  });
});
