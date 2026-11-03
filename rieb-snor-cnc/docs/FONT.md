# The Rieb CNC Khmer font

The app ships one Khmer font of its own: **Rieb CNC Khmer**. It is the workshop's edited copy of Khmer OS NETH, renamed so it never clashes with a Khmer OS NETH that is installed on the computer.

| File | Size | Used for |
| --- | --- | --- |
| `public/fonts/RiebCNC-Khmer-Regular.woff2` | 53,752 bytes | Screen text (loaded first) |
| `public/fonts/RiebCNC-Khmer-Regular.ttf` | 212,136 bytes | Screen text in browsers without WOFF2, and the Text tool's exact outlines |

## What was changed

Only the `name` table.

| ID | Record | New value |
| --- | --- | --- |
| 1, 16 | Family | Rieb CNC Khmer |
| 2, 17 | Style | Regular |
| 3 | Unique ID | Rieb CNC Khmer Regular:Version 1.000 |
| 4 | Full name | Rieb CNC Khmer Regular |
| 5 | Version | Version 1.000; Rieb CNC Khmer, renamed from Khmer OS NETH (December 6, 2025) |
| 6 | PostScript name | RiebCNCKhmer-Regular |
| 10 | Description | Records that this is the renamed, glyph-unchanged copy |
| 13 | Licence | GNU Lesser General Public License, version 2.1 or later |
| 19 | Sample text | រៀបអក្សរ CNC |

The copyright record (ID 0, Danh Hong, 2007) and the trademark record (ID 7) are kept as they were.

Nothing else changes. The script checks the following before it writes, and stops if any check fails:

- These tables are byte-identical to the source: `glyf`, `loca`, `cmap`, `hmtx`, `hhea`, `maxp`, `OS/2`, `post`, `GSUB`, `GPOS`, `GDEF`, `cvt `, `fpgm`, `prep` and `gasp`.
- Every glyph has the same points, contour ends and flags.
- The WOFF2 matches the TTF in `GSUB`, `GPOS`, `GDEF`, `cmap` and `hmtx`.

The font has 714 glyphs and covers all 114 code points of the Khmer block. Its Khmer shaping features (`abvf`, `abvs`, `blwf`, `blws`, `clig`, `pref`, `pres`, `pstf`, `psts`, `abvm`, `blwm`, `kern` and `mkmk`) are untouched, and a unit test checks they are still there.

## Rebuilding

```sh
pip install fonttools brotli
python scripts/rename-font.py                    # reads KhmerOSNETH-Regular.ttf in the project folder
python scripts/rename-font.py path/to/source.ttf
```

The output is reproducible: the `head` timestamps are not recalculated, so running the script twice gives byte-identical files.

| File | MD5 |
| --- | --- |
| RiebCNC-Khmer-Regular.ttf | `3d41359482097c96ceffc06910f9e337` |
| RiebCNC-Khmer-Regular.woff2 | `e451d239c6d8fab34d547e135059d6a9` |

On this computer the original edited font is at `C:\Users\Le221\AppData\Local\Microsoft\Windows\Fonts\KhmerOSNETH-Regular.ttf`. A copy is in the project folder as `KhmerOSNETH-Regular.ttf`.

## How the app uses it

- **Where it shows on screen.** Only in the boxes where the operator types the text to cut, so the letters look like what will be cut.
  - The interface itself (buttons, menus, labels) uses **Khmer OS Content**, at the workshop's request. See below.
  - An `@font-face` rule in `src/styles/app.css` loads the WOFF2 first and falls back to the TTF, with `font-display: swap`.
- **Text tool.** This is the default font, with ក as the reference letter at 120 mm.
  - HarfBuzz (harfbuzzjs, already a dependency) reads the TTF, shapes the text the way the font's own Khmer rules say, and returns the real glyph outlines.
  - No pixel tracing is involved. See [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md) for fonts that are still traced.
- **Offline.** The service worker pre-caches both font files and `harfbuzz.wasm` along with the app.
- **Content Security Policy.** It allows `'wasm-unsafe-eval'` so HarfBuzz's WebAssembly can run. It does not allow `'unsafe-eval'` for JavaScript.

## Licence

Khmer OS NETH is Copyright 2007 Danh Hong and is released under the GNU LGPL, version 2.1 or later. Rieb CNC Khmer is a modified copy of it and is under the same licence.

- The font files are published as they are, so their source is the files themselves.
- `public/fonts/LICENSE.txt` gives the attribution and the licence terms.
- Anyone who receives the app may extract, change and share the font under the LGPL.

## Interface font: Khmer OS Content

Buttons, menus and labels use Khmer OS Content (Copyright 2007 Danh Hong, LGPL 2.1 or later). It is shipped **unmodified**.

| File | Size |
| --- | --- |
| `public/fonts/KhmerOS-Content.woff2` | 51,704 bytes |
| `public/fonts/KhmerOS-Content.ttf` | 200,088 bytes, a byte-for-byte copy of `C:\Windows\Fonts\KhmerOScontent.ttf` |

- Rebuild with `python scripts/ui-font.py` (fonttools and brotli). The script checks that the WOFF2 equals the TTF in `GSUB`, `GPOS`, `GDEF`, `cmap` and `hmtx`.
- The `@font-face` rule tries an installed copy first (`local()`), then the bundled files.
  - It covers Khmer code points only.
  - It has a single weight, declared for every weight, so bold text is not faked by smearing.
- It is preloaded and cached for offline use.
- It is also offered in the Text tool, with exact outlines.

## All the Khmer fonts (2026-11-03)

The owner asked for every Khmer font on the workshop computer to be in the app. This computer has 281 font files that contain Khmer letters. They fall into two groups.

| Group | Fonts | How the app gets them |
| --- | --- | --- |
| Openly licensed: SIL Open Font License, GNU LGPL or Apache 2.0 | 98, after renamed copies with identical glyphs are removed | **Bundled** in `public/fonts/khmer/`, so they work on every device with exact outlines |
| No licence stated, "All rights reserved", "Free for home user only", Microsoft, Samsung, demo versions | about 180 | **Not bundled.** Read from the computer itself, through the browser |

- **Why the second group is not bundled.** The app is a public website, so a font in it is a font given away to anyone who opens the site. That needs the font maker's permission, and those fonts do not give it. Examples: the AKbalthom, Kh CN, Kh SN and Limon fonts, Khmer Rotanak (demo), Khmer Banteay Srey ("free for home user only, not for business"), Khmer UI, DaunPenh and MoolBoran (Microsoft).
- **Bundled fonts** are copied byte for byte by `scripts/bundle-fonts.py`, which reads each font's own licence record. Each font's copyright and licence are in `public/fonts/khmer/LICENSES.txt`, with the full SIL Open Font License.
  - Each font is added to the page only when someone chooses it, under its own name (`RC <id>`), so the app does not start slower. The service worker keeps it for offline use after that.
  - Battambang, Battambang Bold and Moul keep the ids they had before (`battambang-400`, `battambang-700`, `moul-400`), so saved drafts and text find them. They now have exact outlines too.
- **Fonts on this computer.** In Chrome or Edge on a desktop, the font list has **Use all fonts on this computer**. The browser asks once; then every installed font with Khmer letters is listed under *On this computer (exact outlines)*.
  - The font file is read only when the font is chosen. It stays on the computer and is not uploaded.
  - Old Limon-style fonts are left out of that list, because they put Khmer shapes on Latin letters, not on Khmer Unicode.
  - Other browsers and phones still list common installed fonts by name. Those are traced from the screen, and the panel says so.
- **The text box** and the reference letter box now show the chosen font, so what you type looks like what will be cut.

Rebuilding the bundled set, on a computer with the fonts installed:

```
pip install fonttools
python scripts/bundle-fonts.py
```

