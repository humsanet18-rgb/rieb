import { Store } from '../../stores/store';

const KEY = 'rieb-snor.fonts';
const MAX_RECENT = 8;

export interface FontPrefs {
  /** Font ids, most recent first. */
  recent: string[];
  favourites: string[];
}

function read(): FontPrefs {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '{}') as Partial<FontPrefs>;
    const ids = (x: unknown) => (Array.isArray(x) ? x.filter((i): i is string => typeof i === 'string') : []);
    return { recent: ids(v.recent).slice(0, MAX_RECENT), favourites: ids(v.favourites) };
  } catch { return { recent: [], favourites: [] }; }
}

/** Recently used and favourite fonts, kept on this device. */
export const fontPrefs = new Store<FontPrefs>(read());

function save(): void {
  try { localStorage.setItem(KEY, JSON.stringify(fontPrefs.get())); } catch { /* a convenience only */ }
}

export function markRecent(id: string): void {
  const recent = [id, ...fontPrefs.get().recent.filter(x => x !== id)].slice(0, MAX_RECENT);
  fontPrefs.patch({ recent });
  save();
}

export function toggleFavourite(id: string): void {
  const f = fontPrefs.get().favourites;
  fontPrefs.patch({ favourites: f.includes(id) ? f.filter(x => x !== id) : [...f, id] });
  save();
}
