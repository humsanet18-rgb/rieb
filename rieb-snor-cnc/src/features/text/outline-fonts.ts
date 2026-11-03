import { openFont, type HarfBuzz, type OutlineFont } from '../../engines/text-engine/outline';
import { fontBytes, uploadedBytes, type FontChoice } from './render';

let hb: Promise<HarfBuzz> | null = null;
/** HarfBuzz and its WebAssembly load on first use, so the app starts without them. */
export const harfbuzz = (): Promise<HarfBuzz> => (hb ??= import('harfbuzzjs').catch(e => { hb = null; throw e; }));

/** Whether the font's real outlines can be read, rather than traced from its rendering. */
export const canOutline = (f: FontChoice): boolean => !!f.file || f.source === 'local' || uploadedBytes.has(f.id);

const opened = new Map<string, Promise<OutlineFont>>();

/** The font opened for shaping, once per session. Bundled files come from the app (and its offline cache). */
export function outlineFont(f: FontChoice): Promise<OutlineFont> {
  let p = opened.get(f.id);
  if (!p) {
    p = (async () => {
      const bytes = await fontBytes(f);
      if (!bytes) throw new Error('font-bad');
      return openFont(await harfbuzz(), bytes);
    })();
    // A failed load (offline before the first visit, say) is tried again next time.
    p.catch(() => opened.delete(f.id));
    opened.set(f.id, p);
  }
  return p;
}
