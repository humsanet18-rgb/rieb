# Application architecture, November 2026 overhaul

This plan was written before the overhaul, after running the app at 1920, 1366 and 390 px and reading every screen. It replaces the layouts described in [UI_REDESIGN.md](UI_REDESIGN.md). The engines, the project file format and the saved data stay as they are.

## Why ten rounds did not fix it

| Finding | Effect |
| --- | --- |
| Every round moved panels instead of deciding what each area is for. Properties went right, then left, then right, then left. | No stable mental model. Operators re-learned the screen every round. |
| One left rail mixed three different things: canvas tools, Design panels and production screens. It had 19 unlabelled icons. | A tool, a panel and a screen look the same but behave differently. |
| The same setting had several homes. Nesting gap and sheet were in the Design dock, the Nesting window, Quick job and the Options window. Cutting order was in the dock, the Cutting path panel and the Toolpath window. | Operators could not tell which control was "the real one". |
| Production was five screens: Designs, Nesting, Machine, Cutting path and Editor. All five showed the same sheet canvas, with a different left panel. | Five navigation targets for one canvas. |
| The top bar held menus, the project name, the save state, a six-step stepper, a "Next" button, undo/redo, four icon actions, help, a machine chip and the language. | Everything competed for attention, and the step names disappeared below 1680 px. |
| A 20-icon command strip with no labels sat over the canvas. | Hard to learn, and it repeated the menus. |
| The page was dark grey on a dark grey desk. | The page boundary was barely visible. |
| Two bottom rows: a "timeline" and a status line. | Less canvas, and the same cutting summary as other places. |
| `app.css` grew to 100 KB with overrides from each round. | Small changes broke other screens. |

## Data problems found during the audit

| Problem | Risk |
| --- | --- |
| The Text tool's typed text is stored globally in `localStorage`, not in the document. | **Old letters appear in a new document**: in the Text tool preview and in Quick job. |
| Selection, the Quick job's own curves, the text-edit target, toolpaths and the TAP confirmation were never reset when another project was loaded. | Objects, paths or a confirmation from one document showed in another. |
| Nesting, SVG import and Convert to curves are asynchronous. If the operator switched project while one was running, the result was committed into the new project. | **Cross-document leak.** |
| File → *Save As* only downloaded a backup file. | No real Save As. |
| Undo history holds whole project snapshots, including the id. | Any feature that changes the id (such as a real Save As) would let Undo write into the original document. |
| Renaming the project committed and saved on every keystroke. | Each letter was its own undo step. |
| Two browser tabs with the same project overwrote each other silently. | Lost work. |

## The new structure

```text
┌───────────────────────────────────────────────────────────────────────────┐
│ Logo  File Edit View Text Object Arrange CNC Window Help │ Name ● │ [Design | Nest & Cut] │ ↶ ↷ │
├───────────────────────────────────────────────────────────────────────────┤
│ Property bar: options of the current tool, or commands for the selection   │
├──┬─────────────────────────────────────────────────────────┬──────────────┤
│  │ ruler                                                    │ Properties   │
│T │                                                          │ ▸ Object     │
│o │                    canvas (largest area)                 │ ▾ Position…  │
│o │                                                          │ ▸ Transform  │
│l │                                                          │ ▸ Curves     │
│s │                                                          │ ▸ CNC        │
├──┴─────────────────────────────────────────────────────────┴──────────────┤
│ X, Y │ selection W × H │ mm │ zoom % │ objects │ machine │ ● Saved        │
└───────────────────────────────────────────────────────────────────────────┘
```

### Screens

| Screen | Purpose | Replaces |
| --- | --- | --- |
| **Start** | New document, Quick job, Open, Import SVG, recent documents with pictures, samples | Home |
| **Workspace, Design view** | Draw, type Khmer text, convert, join, arrange letters | Design page |
| **Workspace, Nest & Cut view** | Pieces, foam sheet and nesting, machine, cutting path, simulation, export | Designs, Nesting, Machine, Cutting path and Editor screens |
| **Quick job** | Text → foam → machine file in three steps, for ordinary jobs | (kept, restyled) |
| **Workshop** | Customers, orders, stock, money | (kept) |

**Open** and **Options** become windows over the workspace, not pages. Settings and Options were two copies of the same fields; they are now one Options window.

### One home for every setting

The rule for the whole app is that **a value you type has exactly one place where it is edited**. A command can have several ways in: a menu, the property bar, a panel button and a shortcut.

| Setting | Its one home |
| --- | --- |
| Text, font, reference letter, height, width, alignment, spacing | Properties → Text |
| X, Y, W, H, angle, skew | Properties → Position & Size, Transform |
| Page size, unit, grid, snap | Properties → Document (nothing selected) |
| Foam sheet, gap, margin, arrangement, rotation, search time | Nest & Cut → Properties → Foam sheet & nesting |
| Clamps and start box | The Nesting window (*More nesting options…*) |
| Machine profile | Nest & Cut → Properties → Machine; details in the Machine window |
| Cutting order | Nest & Cut → Properties → Cutting path |
| Beginner or advanced commands, language, theme, Standard toolbar | Edit → Options |

The Nesting, Toolpath and Machine windows are larger editors of the same settings, with a preview and a Cancel that puts everything back. While one is open, its section in Properties shows *These settings are open in the … window* instead of a second set of fields, so there is never more than one place to type a value at a time.

### Left: toolbox

| Design view | Nest & Cut view |
| --- | --- |
| Pick ▸ (Pick, Move) · Shape (node edit) · Freehand ▸ (Freehand, Line, Polyline) · Rectangle · Ellipse · Polygon ▸ (Polygon, Star, Spiral, Grid) · Text · Zoom ▸ (Zoom, Pan) · Measure | Select pieces · Pan |

The toolbox has a single column of 40 px slots. A corner triangle marks a flyout.

### Top: property bar

| Context | Contents |
| --- | --- |
| Pick, nothing selected | Page size (opens Document), Import SVG, Text tool, Select all, grid, snap, rulers |
| Selection | What is selected and its size; rotate, mirror; Join, Separate, Clean; group; to front or back; Edit text; Check; **Send to nesting** |
| Text tool | Where the text goes, the live size, **Convert to curves** |
| Drawing tool | That tool's options (sides, points, depth, turns, cells) |
| Shape tool | Add node, delete node, make straight, make curved |
| Zoom, Pan, Measure | Zoom out, zoom in, 100 %, fit page, fit selection |
| Nest & Cut | Sheet ◀ n of N ▶, select all, snap, zoom, fit, layers, **Nest** |

### Right: Properties

One panel. It can be resized and folded away. Sections fold. Only the sections that apply are shown, and only the most relevant one opens.

| Design view context | Sections (open ones in bold) |
| --- | --- |
| Nothing selected | **Document**, Grid & snap, Layers, CNC |
| Text tool | **Text** |
| Selection | Object, **Position & Size**, Transform, Alignment, Curves, Text (text curves only), CNC / Cutting |
| Arrange letters, Check before cutting | The task section opens at the top with a close button |

| Nest & Cut view | Section | Status dot |
| --- | --- | --- |
| 1 | Pieces | has pieces |
| 2 | Foam sheet & nesting | layout up to date |
| 3 | Machine | profile valid |
| 4 | Cutting path | path without errors |
| 5 | Simulation | — |
| 6 | Export | confirmed and downloadable |

The dots replace the six-step stepper in the top bar. The panel foot always shows the **next step** as one button: *Nest pieces*, then *Review the path*, then *Export TAP*.

### Bottom: status bar

The bar shows the cursor X and Y, the selection size, the unit (which can be changed), the zoom (click to fit), the object or piece count, the machine profile and its check state, and the save state. The cutting simulation adds a playback row above it in Nest & Cut once a path exists.

### Responsive behaviour

| Width | Behaviour |
| --- | --- |
| ≥ 1280 | Everything docked. Panel 300 px, resizable 260–480 (at most 36 % of the width) |
| 1024–1279 | The brand shows the logo only; the view switch shows icons |
| 600–1023 | The menus open from ☰. Properties opens over the canvas as a drawer from the Properties button, with a shaded backdrop that closes it. The toolbox stays on the left |
| < 600 | The toolbox runs along the bottom, under the canvas. Properties is a sheet from the bottom. The language button is on Start; in the workspace it is in Edit → Options. The property bar scrolls inside itself at every width |

## Data safety design

- **One session per document.** Each load or new document increases a session number. Every asynchronous job (nesting, import, convert, toolpaths) records the session it started in, and its result is dropped if the session changed.
- **One reset point.** `switchProject()` saves the old document first. If it cannot be saved, it asks before continuing. It then loads the new document, clears undo/redo, and calls every registered reset: selection, tool, text draft, text-edit target, Quick job, toolpaths, confirmation, playback, running jobs.
- **The typed text belongs to the document.** A new or opened document starts with an empty text box. Font, reference letter and height stay as preferences.
- **Real Save As.** It writes an independent copy with a new id and name, and switches to it. Undo history is moved onto the new id, so Undo can never write into the original.
- **Undo guard.** Undo and Redo refuse any snapshot whose id is not the open document's.
- **Conflict check.** Each save checks, in the same IndexedDB transaction, that the stored copy is still the one this tab last loaded or saved. If another tab saved it in the meantime, nothing is overwritten. The status bar shows the conflict, and the operator can save as a copy or reload.
- **Untouched new documents are not stored** until something changes. This keeps the list free of empty "New project" entries.
- **Save on hide.** The app saves when the tab is hidden, because phones close background tabs.
- **Windows do not hold back earlier work.** A settings window (Nesting, Toolpath, Machine) keeps its own edits provisional until Apply. A change made before it opened is written the moment it opens, so a hidden or closed tab never loses it.
- **Finished jobs are written at once.** Editing waits 0.6 s after the last change before it saves, so typing does not cause a write per key. A nesting result, an import and Apply in a settings window are written immediately.

## Implementation order

1. Data safety core and its unit tests.
2. Shell: top bar, property bar, toolbox, Properties, status bar. View switch.
3. Design Properties sections. Nest & Cut Properties sections.
4. Start screen, the Open window, and one Options window.
5. The Shape (node) tool.
6. A new stylesheet: tokens, shell, panels and canvas. Dead rules are removed.
7. Responsive layouts.
8. Tests: unit, end-to-end, and data safety with two Khmer projects.
9. Three screenshot review passes at 1920, 1366, 1024, 768 × 1024, 390 and 360 px.
