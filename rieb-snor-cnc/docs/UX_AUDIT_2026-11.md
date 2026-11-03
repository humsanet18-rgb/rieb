# UX audit and redesign plan, November 2026

This audit was done before the redesign, as the master brief asks. It covers the code on `main` at commit e8cc09f, plus the uncommitted change that widened the canvas.

## Architecture

| Part | What it is |
| --- | --- |
| Framework | React 19, TypeScript (strict), Vite 8. No router: the screen is `uiStore.section`, and windows are `uiStore.dialog` |
| State | Small stores (`Store`/`useStore`): `projectStore` (the project, with undo and redo, one step per `commit`), `uiStore`, `designStore`, `textStore`, `textTool`, `quickStore` |
| Engines | Vector document, Clipper booleans, HarfBuzz text outlines, nesting and toolpaths in web workers, G-code (TAP), SVG and ZIP export |
| Storage | IndexedDB projects with autosave. Preferences in `localStorage`. No server, no login: the app is static and runs offline |
| Tests | Vitest for engines and stores. Playwright end-to-end in Chromium and WebKit |

## Screen inventory

| Screen or window | Where it is | What it does |
| --- | --- | --- |
| Home | `app/Home.tsx` | Quick job, import, Khmer text, sample, open; current project; recent projects |
| Quick job | `features/quick` | Text → foam → TAP in three steps |
| Design workspace | `features/design` | Menu bar, toolbar, toolbox with flyouts, property bar, canvas with rulers and grid, properties panel (Object, Style, Layers, Page), Text tool panel, nesting panel, status bar |
| Design windows | `DesignDialogs.tsx`, `OptionsDialog.tsx` | Command palette, shortcuts list, toolbar customizing, Options |
| Designs (import) | `Workspace.tsx` + `svg-import` | Design list, copies, keep orientation; Import SVG window with a report |
| Arrange and layout | `Workspace.tsx` + `nesting` | Layout summary, layouts table, cut order; Nesting window |
| Cutting path | `cutting-path` | Path settings, review, simulation; Toolpath window |
| G-code check | `editor` | TAP editor and checks |
| Machine | `machine-settings` | Machine profiles and calibration window |
| Export | `export` | TAP, ZIP, SVG, PDF report window |
| Khmer text window | `text/TextModal` | Six-step text to outlines (older path, kept) |
| Projects | `projects` | List, open, rename, delete, backup |
| Shop | `shop` | Orders, customers, stock, money, production |
| Settings | `app/Dialogs.tsx` | Language, theme, guide, storage |
| Help | `app/Dialogs.tsx` | Guide |

## Problems found

The brief's sections are A–J.

| # | Problem | Brief | Severity |
| --- | --- | --- | --- |
| 1 | The font list is one long drop-down of 100+ names: no search, no categories, no preview in each font, no recently used fonts | C, I | High |
| 2 | There is no font manager. You cannot see a font's source, licence, exact or traced status or Khmer coverage, or remove a loaded font | I | High |
| 3 | *Arrange* on the design page is one button: rows across the page, with the nudge distance as the gap. You cannot set equal height, row or column spacing or row width, and there is no preview before applying | D | High |
| 4 | Every size is in mm only. Workshops often think in cm ("ក = 12 cm") | E | Medium |
| 5 | Settings live in two places: Settings (language, theme, storage) and Design → Options (everything else). Neither has all the categories | J | Medium |
| 6 | Home shows recent projects without a picture of them, and has no recently used fonts | A | Medium |
| 7 | There is no way to measure a distance on the canvas | B | Medium |
| 8 | There is no node editing. The menus do not claim there is, which is correct | F | Noted; not built in this round |
| 9 | The CNC checks (open paths, tiny parts, duplicates) are spread over the properties panel, *Clean* and the production screens | G | Medium |
| 10 | Export is in two places: SVG from the design page, and TAP, ZIP, SVG and PDF from Export. Both work; the design one exports the page only | H | Low. Both kept, each linking to the other |

Already fixed in earlier rounds (see [UI_REDESIGN.md](UI_REDESIGN.md)): the CorelDRAW-style toolbox and property bar, the Options window, Quick job, the Khmer OS Content interface font, 100 bundled fonts plus the computer's fonts, and a wider canvas on the working screens.

## Plan for this round, in order

1. **Units.** One preference, mm or cm, for the lengths people type: text height, arrangement spacing and the page. Values are stored in mm as before, so projects do not change.
2. **Font Studio.** A font browser with search, categories, a preview of each font in itself, recently used fonts, and favourites. A **Font Manager** window shows each font's details and a Khmer coverage check, and can remove loaded fonts.
3. **Arrange letters.** A panel with:
   - equal height (optional);
   - row spacing, column spacing and maximum row width;
   - alignment in the row;
   - reading order kept as it is;
   - a live preview on the canvas, then Apply as one undo step.
4. **Settings.** One categorized Settings screen, built from the same parts as Options: General, Appearance and language, Fonts, Canvas, Units, Shortcuts, CNC, Export, Advanced.
5. **Home.** Project pictures and recently used fonts.
6. **Measure tool** in the toolbox: drag to measure a distance and an angle in the current unit.
7. **CNC check** on the design page: one list of open paths, tiny parts and overlaps for the selection or the page, each with a fix where one exists.

Not in this round:
- Node editing. This is a large tool of its own. It is listed in [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md), and is not shown as if it existed.
- Guides dragged out of the rulers.

## Outcome

All seven steps were built and tested. What each one does is in [UI_REDESIGN.md](UI_REDESIGN.md#master-redesign-round-1-2026-11-03), and their limits are in [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md#design-tools-added-in-november-2026). Test runs are in [TEST_RESULTS.md](TEST_RESULTS.md).

| # | Problem | Now |
| --- | --- | --- |
| 1, 2 | Font list and no font manager | Font Studio |
| 3 | One-click arrange | Arrange letters panel, with a preview |
| 4 | mm only | mm or cm |
| 5 | Settings in two places | One categorized Settings page, using the same fields as Options |
| 6 | Home without pictures or fonts | Project thumbnails; fonts used last |
| 7 | No measuring | Measure tool |
| 8 | No node editing | Still not built |
| 9 | CNC checks spread out | Check before cutting |
| 10 | Two export places | Unchanged, by choice |
