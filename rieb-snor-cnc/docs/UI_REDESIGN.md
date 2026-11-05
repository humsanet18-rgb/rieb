# UI/UX redesign (November 2026)

The app moved from one long accordion of numbered steps to a desktop CAD/CAM layout: a side rail of screens, a workspace with a control panel, the sheet canvas and a properties panel, and a status bar. The engines, file formats and saved projects are unchanged; projects saved before the redesign open as they were.

## Layout

| Area | What it holds |
| --- | --- |
| Top bar | Home, project name, save state, undo/redo, new/open/save, theme, help, language. On phones the file actions move into a ⋯ menu. |
| Side rail | Home · Design (SVG Import, Khmer Text, Nesting & Layout) · Production (Machine, Cutting Path, G-code & Export, Editor) · Manage (Projects, Workshop, Settings). A dot shows each step's state: done, out of date, or has errors. Labels show from 1440 px; icons only below. |
| Left panel | Controls for the current screen, in titled cards with ⓘ explanations, and a "Next: …" button. It can be hidden. |
| Canvas | Sheet, rulers, grid, toolpath, direction arrows, start and end marks, row bands, issue markers, selection box with dimensions. Toolbar: sheets, pan/box-select/select-all, zoom, fit, layers. |
| Right panel | Selected piece(s) (size, position, rotation, align/distribute) and job totals. It can be hidden. |
| Status bar | Cursor position, zoom, sheet size, selection, path state, machine profile. |

### Breakpoints

| Width | Behaviour |
| --- | --- |
| ≥ 1440 | Rail with labels, both panels docked. |
| 1200–1439 | Icon rail, both panels docked; sheet size, profile and playback note leave the status bar. |
| 900–1199 | Properties open as an overlay drawer from the canvas toolbar. |
| < 900 | Bottom tab bar (Home, Import, Nest, Path, More); the rail opens from More. Canvas on top, the control panel as a bottom sheet that can be closed. |
| < 600 | Zoom ± buttons hidden (pinch to zoom), sheet arrows hidden when there is one sheet, playback only on Path, Export and Editor. |

## New screens and features

- **Home**: start actions (import, Khmer text, sample, open), current project with job progress and Continue, recent projects, and a guide that can be hidden.
- **Khmer Text**: six numbered steps with done/current/waiting states. The browser lays out the text, so Khmer shaping is correct. The reference glyph (default ក) is scaled to the target height in mm. The outlines are traced from the rendered text, checked for small pieces and sheet fit, and added to the project as an ordinary design or downloaded as SVG. Bundled fonts: Battambang 400/700 and Moul; installed Khmer fonts are detected; a font file can be loaded for the session.
- **Projects** and **Settings** became pages instead of dialogs.
- **Multi-select**: Shift/Ctrl-click, box select (tool or Shift-drag), Ctrl+A, and moving several pieces at once with drag, arrows (Shift = 10 mm) or R.
- **Align and distribute** for selected pieces in manual mode.
- **Row grouping**: the cutting engine now returns the rows it built the stroke from (`Stroke.rows`). The row list, the row bands on the canvas and the cutting order all read that one result, so they cannot disagree.
- **Confirmations** before deleting designs, layouts, profiles and projects, and before clearing all data. The browser warns before leaving with unsaved changes or a running job.

## Not built, and why

No control was added for these, so the UI has no fake controls:

- Group/ungroup, and delete/duplicate of a single placed piece. Pieces come from design quantities; use the copies counter or remove the design.
- Random arrangement. The search already tries many orders; a random button would not add anything useful.
- Kerf offset. It is explained in a card on Cutting Path but not applied to the geometry.
- Sending to the machine. The app writes TAP files; Mach3 loads them.
- Uploaded fonts last only for the session.

## Tool-based Design workspace (2026-11-03)

The Design workspace now works like CorelDRAW or Photoshop: pick a tool on the left, set it on the right, see the result on the page.

- **Top bar.** The six job steps (Create → Convert → Arrange → Nest → Validate → Export) are shown with their state. Beside them is one **Next action** button, for example *Type Khmer text*, then *Add to nesting*, then *Nest the pieces*.
  - Step names show from 1680 px; narrower bars show the numbers, with the names in tooltips.
  - Below 1200 px only the Next action stays, and below 1024 px it is icon-only.
- **Main toolbar** (default set): New, Open, Save, Undo, Redo, Import SVG, Text, Convert to curves, Join, Separate, Clean, Arrange, Align centre, Distribute, Fit page, Focus, Add to nesting, Export SVG, Export TAP, Settings, Help.
  - Toolbars that were saved with the old default are upgraded. Customised toolbars are left alone.
- **Toolbox** in labelled groups (replaced the same day by flyout slots, see *CorelDRAW-style toolbox, property bar and Options* below):
  - Design: Select, Move, Text, Import SVG, Zoom, Pan.
  - Typography: Font, Text size, Reference letter, Alignment, Line spacing, Convert to curves. Each opens the Text tool with that field focused.
  - Vector: Select curves, Join, Separate, Clean, Duplicate, Delete.
  - Layout: Arrange, Align (jumps to the Align section), Distribute, Same-height rows, Nesting.
  - Draw: the shape tools.
  - It is two columns wide, and one column below 900 px.
- **Properties panel** follows the context:
  - With the Text tool: text, font, reference letter and height, alignment, line spacing, live size. Letter spacing and joining are under Advanced. The panel has one big Convert button.
  - With an object selected: name, position, size, rotation, Edit text (for text curves), then the Curves, Align & distribute and Output sections.
  - With Nesting: sheet, gaps, arrangement, clamps and search time (under Advanced), and Send & nest.
  - Otherwise: the Object, Style, Layers and Page tabs as before.
- **Phones.** The panel is a bottom sheet over the canvas, and the Convert button stays visible at its foot.

## Quick job and a calmer workspace (2026-11-03, after workshop feedback)

The owner found the tool-based workspace complicated and asked for **Khmer OS Content** on buttons. In response:

- **Interface font.** All interface text in Khmer now uses Khmer OS Content. The heavy Rieb CNC Khmer face is kept for the text-to-cut boxes and as the Text tool default. See [FONT.md](FONT.md).
- **Quick job** (`ការងាររហ័ស`) is the big blue button on Home, and the first item in the dock. It covers the whole job in three steps on one screen.
  - The screen has the form on the left and a large real-size preview on the right. On phones the preview sits on top.
  - Back and Next buttons are fixed at the foot of the form.

  | Step | The operator | The app |
  | --- | --- | --- |
  | 1. Text | Types Khmer text, sets the height of ក, alignment and font, or imports an SVG | Shows the text at its real size in mm |
  | 2. On the foam | Can change foam size, gap, arrangement and copies | Nests by itself. If anything changes, it asks for **Nest again** before going on |
  | 3. Machine file | Chooses the machine profile, ticks the confirmation, downloads the TAP (a ZIP when there are several sheets) or SVG | Shows the check result and wire length |

  - It uses the same engines as the full workspace: HarfBuzz outlines, the nesting worker, the toolpath worker and the validation.
  - The confirmation is still required before a TAP can be downloaded.
  - Going back and changing the text replaces the curves; it does not add a second copy.
  - **Full workspace** (top right) opens the Design workspace with the same curves.
- **Decluttered full workspace.**
  - The dock's canvas tools have short names ("Select", "Pan"); the long explanations stay in the canvas toolbar tooltips.
  - The save text no longer squeezes the job steps. Below 1680 px only its icon shows, with the text as a tooltip.
  - The Typography group of the toolbox appears only while the Text tool is on or text curves are selected.

## CorelDRAW-style toolbox, property bar and Options (2026-11-03)

The owner asked for the tool groups and settings to be arranged like CorelDRAW and Photoshop.

- **Toolbox: one 48 px column of slots.** Each slot shows one tool. A small corner triangle means it holds related tools in a flyout.

  | Slot | Tools in it |
  | --- | --- |
  | Select | Select, Move |
  | Zoom | Zoom, Pan |
  | Lines | Freehand, Line, Polyline |
  | Rectangle | Rectangle |
  | Ellipse | Ellipse |
  | Shapes | Polygon, Star, and in Advanced mode Spiral and Grid |
  | Text | Khmer Text |

  - The flyout opens from the corner triangle, by holding the button for about half a second, by right-clicking it, or with the Right arrow key. Escape closes it.
  - The slot then shows the tool last picked from it, as CorelDRAW does. A keyboard shortcut for a tool inside a flyout switches the slot as well.
  - Thin lines split the slots into three groups: picking and viewing, drawing, and text.
- **Property bar** under the toolbar. Like CorelDRAW's property bar and Photoshop's options bar, it changes with the tool and the selection.
  - Select tool, nothing selected: page width and height, *Page = sheet*, grid and nudge.
  - Select tool, something selected: X, Y, W, H with a lock-ratio button, then:
    - quarter turns and mirrors;
    - join, separate, clean, combine and break apart;
    - align, distribute and arrange;
    - *Edit text* for text curves;
    - *Add to nesting*.
  - Drawing tool: the tool's own options, such as sides or star points. Once a shape is drawn and selected, the same size and shaping fields follow them.
  - Text tool: font, height, reference letter, alignment, line spacing and Convert. The live preview follows each change.
  - Zoom and Pan: the zoom commands.
  - Number fields apply on Enter or when you leave the field. Each change is one undo step.
  - On narrow screens the bar scrolls sideways inside itself. The page does not scroll.
  - The rotate and mirror buttons moved from the Properties panel to the bar. Typed rotation stays in the panel.
- **Options window** (*Tools → Options*, or **Ctrl+Alt+O**). Categories on the left, settings on the right, as in CorelDRAW's Options and Photoshop's Preferences.

  | Category | Settings |
  | --- | --- |
  | Workspace | Language, theme, Beginner/Advanced mode, show toolbox, show properties |
  | Page and grid | Page size, *Page = sheet*, grid size, nudge, show grid, rulers, snap |
  | Text | Default font, reference letter, height, line spacing, join pieces |
  | Foam and machine | Foam sheet size, gap, margin. Buttons open Machine settings and the full Nesting window |
  | Customize | Toolbar customizing, keyboard shortcuts, command palette, app Settings |

  - Every setting applies at once. Each is the same setting the bars, panels and Settings page change, so there is no second copy to keep in step.
  - No new saved data was added. Old projects and preferences open unchanged.

## More room for the sheet on the working screens (2026-11-03)

The owner found the canvas on *Arrange and layout* too narrow. At 1920 px, the canvas had about 850 px: the dock with names took 220 px, the left panel 344 px, and a Properties panel 288 px that only said "select a piece".

- **Dock.** On Designs, Arrange, Cutting path, G-code and Design, the dock shows icons only (56 px). The names stay as tooltips. Home keeps the names.
- **Left panel.** 300 px instead of 344 px. *Cut order* appears only once there is a layout, because before that it could only say "make a layout first".
- **Properties panel.** It steps aside while it has nothing to show: no layout and nothing selected. It comes back with the job totals after nesting, and with the piece's settings when something is selected. Hiding it by hand still works as before.
  - Its "select a piece" hint is now one line without a box, so the job totals sit higher.
- **Result at 1920 × 1080.** Before nesting, the canvas is about 1560 px wide. After nesting, it is about 1270 px.

## Master redesign, round 1 (2026-11-03)

Planned in [UX_AUDIT_2026-11.md](UX_AUDIT_2026-11.md). Each item is a real tool. Nothing was removed, and projects saved before this round open unchanged.

| Area | What changed | Where |
| --- | --- | --- |
| Units | One preference, mm or cm, for every length people type or read in Design, the Text tool, Quick job and Options. Rulers, the status bar and the text preview follow it. Lengths are still stored in mm | `app/units.tsx`; Options → Workspace, the property bar, Settings → General |
| Font Studio | Search, filters (recent, favourites, text, titles, handwriting, computer, uploaded), each font previewed in itself with the typed text, keyboard use, and details: source, licence, exact or traced, a 78-letter Khmer check, favourite, and remove for uploaded fonts | `text/FontStudio.tsx`; the ⋯ button beside every font list |
| Arrange letters | A panel instead of the one-click rows. Settings: equal height, gap between letters, gap between rows, row width (or page width), alignment in the row, and order (reading order or drawing order). A dashed preview shows on the canvas before anything moves, and Apply is one undo step | `design/ArrangePanel.tsx`, `vector-engine/arrange.ts`; toolbar and Arrange menu |
| Settings | One page with categories: General and appearance, Page and grid, Text and fonts, Sheet and machine, Toolbars and shortcuts, Storage. It uses the same fields as Design → Options, so the two can never disagree | `app/Dialogs.tsx`, `design/OptionsDialog.tsx` |
| Home | Each project has a small drawing of its outlines, on Home and on Projects. A *Fonts you used last* panel shows each font in itself, and starts the Text tool with it | `services/thumbnail.ts`, `components/ProjectThumb.tsx`, `app/Home.tsx` |
| Measure | A Measure tool (U), in the Zoom slot of the toolbox. Drag between two points to read the distance, angle, Δx and Δy in the chosen unit. Shift keeps the angle to 15° steps. Nothing is added to the design | `design/DesignCanvas.tsx` |
| Check before cutting | One list for the page, as Send to production takes it: open lines, tiny pieces and repeated outlines, and groups of separate objects that overlap. Each row has **Show them** and a fix: Close, Clean or Join each group. Each fix is one undo step | `vector-engine/checks.ts`, `design/CheckPanel.tsx`; CNC menu and the Output section |

Settings has no Export or Advanced category, because there are no export or advanced settings to put in them. Export choices stay in the Export window, where they are used.

## One panel on the right, like a photo editor (2026-11-03, after workshop feedback)

On a 1366 × 768 laptop the Arrange, Cutting path, G-code and Designs screens had a panel on each side of the sheet, and both showed the same totals, so the sheet was only about 720 px wide. Now:

- The tools and dock stay on the left, the sheet is in the middle, and there is one panel on the right, as in Photoshop. You can widen it by dragging its left edge (the width is remembered) or hide it with its button.
- The selected pieces appear as the first card in that panel, so selecting a piece no longer changes the sheet's width or moves the sheet under the cursor.
- The layout and sheet totals (sheets, pieces, area, usage, waste, cut length, time, leftover) are shown once, in the Arrangement card on the Arrange screen and in a "This layout" card on the other screens.
- On short screens the icon dock packs more tightly, so every item stays visible at 768 px height.
- On the Design screen, a narrow properties panel shows the name only on the open tab; the other tabs show their icon, with the name as a tooltip.

At 1366 px the sheet on the Arrange screen went from 65 % to 94 % zoom. Phones keep the bottom sheet.

## One dock on the left for every tool and setting (2026-11-03)

This round follows the "one side for all tools and settings" brief. It replaces the right-hand panel from the previous round. Projects saved before this round open unchanged, and the drawing, nesting, cutting and export logic is unchanged.

**Layout**

- **Top:** the menus (File, Edit, View, Object, Arrange, CNC), undo and redo, Open, Save, Export SVG, G-code and export, Help, the machine profile, and the language button.
  - The machine chip shows whether the profile has been checked on the machine. It also says plainly that the app writes TAP files for Mach3 and does not connect to the machine.
- **Left:** a narrow rail of icons with one panel beside it.
  - The rail is in three groups:
    - **Canvas tools:** select, zoom/measure, lines, rectangle, ellipse, shapes, text.
    - **Design panels:** fonts, size, position and transform, align, convert text to curves, join/weld, SVG and layers.
    - **Production screens:** CNC nesting, foam cutting, cutting parameters, animation and preview.
  - The panel always shows the settings for what is in use:
    - The current tool's settings.
    - The selection's properties when something is selected; deselecting goes back to the tool's settings.
    - The chosen panel or screen.
  - Each panel has a search box for tools and commands, and its sections can be folded. It can be widened by dragging its right edge (the width is remembered) and hidden with Ctrl+B or the rail's last button. When it is hidden, the canvas takes the room.
- **Centre:** the canvas only. Nothing is docked to its right.
- **Bottom:**
  - A status line: cursor, zoom, selection size, layer, save state, job progress, and the machine.
  - Above it, a cutting timeline that can be folded: playback once a path exists, otherwise a short cutting summary.

**Every important icon has a tooltip with its shortcut.**

**Phones and portrait tablets:**

- The rail runs along the bottom.
- The panel opens as a sheet between the canvas and the rail, so it never covers the canvas or the status line.
- The menus open from the ☰ button.

**What moved**

| Was | Now |
| --- | --- |
| Properties panel on the right of the Design page, with its own tabs | The left dock, one panel per job |
| Property bar under the menus | The same fields in the dock: Draw, Text & fonts, Size, Selection |
| Design menu bar above the canvas | In the top bar |
| Twelve Design menus | Six; the Help, Tools, Layout, Text, Path and Window commands are in File, Edit, View, Object and Arrange |
| Theme button in the top bar | View → Theme (dark is the default) |
| *New* button in the top bar | File → New |
| Home, Projects, Shop and Settings in the dock | File menu, the logo (Home) and Open (Projects) |
| Pinning tools in the dock | Removed; the dock's search finds any tool or command |
| Phone tab bar | The rail along the bottom |

Covered at the time by `tests/e2e/dock.spec.ts`, which the overhaul below replaced with `tests/e2e/shell.spec.ts`:

- no right-hand sidebar;
- every rail item opens its own panel;
- the drawing is kept while switching;
- the canvas widens when the panel folds;
- search and tooltips;
- the folding bottom bar;
- no horizontal overflow at 1280, 820 and 390 px.

## The overhaul: one frame for the whole app (2026-11-04)

The rounds above moved panels from side to side without fixing the cause, which [UI_ARCHITECTURE_2026-11.md](UI_ARCHITECTURE_2026-11.md) sets out. The main problems were these:

- The same value could be typed in several places.
- Production was five screens that all showed the same canvas.
- Commands and settings were mixed in one dock.
- New, Open and Save As could leak text, undo history or autosaves into another document.

This round replaces the shell instead of patching it. The drawing, nesting, cutting-path, G-code and export engines are unchanged, saved projects open as before, and the brand is **រៀបអក្សរ CNC**.

**The frame, the same in both views of a document (Design, and Nest & Cut)**

| Area | What it holds |
| --- | --- |
| Top bar | Logo and name (to Start). File, Edit, View, Text, Object, Arrange, CNC, Window and Help. The document's name and save state, the Design / Nest & Cut switch, undo and redo, language, and the Properties button |
| Property bar | What the current tool or selection can do, with the same height and position for every tool, so the canvas never moves. The page with nothing selected; drawing options with a drawing tool (followed by the selection's commands when something is selected); size, rotate, flip, join, separate, clean, group, order, Check and Send for a selection; text size and Convert for the Text tool; node commands for the Shape tool; zoom for Zoom, Pan and Measure; sheets, select, zoom, layers and Nest in Nest & Cut |
| Toolbox (left) | Pick, Shape, Text, Rectangle, Ellipse, Line/Polyline/Freehand, Polygon/Star/Spiral/Grid, Zoom/Pan/Measure. Flyouts open from a small corner mark, and tooltips name each tool with its shortcut. In Nest & Cut: Select and Pan; zoom, select-all and snap are on the property bar |
| Canvas | The page (white in both themes), rulers, grid and snap, handles, and the node overlay. In Nest & Cut: the sheet, toolpath, bridges, zones and playback |
| Properties (right) | One panel that can be folded (Ctrl+B) and resized from its left edge. Its sections follow the context. With nothing selected: Document, Grid, Layers, CNC. With the Text tool: Text. With a selection: Object, Text curves, Position & size, Transform, Align, Curves, Layers, CNC. In Nest & Cut it holds the job in order (Pieces, Foam sheet & nesting, Machine, Cutting path, Simulation, Export), each with a done / out of date / errors mark and a *Next step* button at the foot. Only the most relevant sections open by default; for a selection that is Object and Position & size |
| Status bar | Cursor, selection size, unit (mm/cm, changeable), zoom, object or piece count, the machine and its check state, save state |

**Rules the frame keeps**

- **A value you type has one place to be typed.** Options holds preferences only: language, theme, unit, beginner or advanced commands, toolbars, fonts and storage. The Grid section no longer repeats the beginner/advanced switch. The Nesting, Toolpath and Machine windows are larger editors of the same settings, with a Cancel. While one is open, its Properties section says *These settings are open in the … window* instead of drawing a second set of fields.
- **Commands can have several ways in**: a menu, the property bar, a section button and a shortcut.
- **Window → Layers and Page setup always show their section.** Page setup clears the selection to show the page. Layers is in the selection's sections too, where *Move here* puts the selection on another layer.
- **Send to production moves on.** It takes the pieces to Nest & Cut with the nesting section open, because nesting is the next step.
- **There is one primary button at a time** in Nest & Cut: the *Next step* at the foot of Properties. The Nest buttons in the section and on the property bar are secondary.

**Start, Open and Options**

- **Start** has two columns. The left holds New, Quick job, Open, Import SVG and the workshop. The right holds the open document with its thumbnail, recent documents, the five steps and the fonts used last.
- **Open** and **Options** are windows over the work, not pages. Choosing the open document in Open now closes the window.

**Shape tool (F10)**

- Pick nodes by clicking them or by dragging a box, then drag them or nudge them with the arrow keys.
- Double-click adds a node, and Delete removes nodes. Add node, To curve and To line are on the property bar.
- Each change is one undo step.
- Node marks shrink when a Khmer word has hundreds of nodes, so the letter stays readable.

**Responsive**

| Width | Behaviour |
| --- | --- |
| ≥ 1280 | Everything docked |
| 1024–1279 | Logo without the name, view switch as icons |
| 600–1023 | Menus under ☰. Properties opens over the canvas as a drawer with a backdrop that closes it |
| < 600 | Toolbox along the bottom. Properties as a bottom sheet. The language button is on Start; in the workspace it is in Edit → Options |

New opens the Text tool with its text box showing, also on tablets and phones, so the operator can type straight away.

**Bugs found and fixed during this round**

- A crash (React #185) on a fresh document with the Pick tool. The page-size selector returned a new object on every read.
- A crash in development, *Cannot access 'openArrange' before initialization*, caused by a circular import.
- With the Nesting window open, its mode and arrangement radio buttons shared their group name with the copy in the panel behind it, so clicking them in the window did nothing.
- The Properties drawer was 1 px wide at 768 px and pushed the page sideways.
- A stray icon floated on Start, because the thumbnail placeholder reused the canvas's `.empty` class.
- *Go to Nesting* on the canvas opened a window instead of nesting.
- Window → Layers did nothing while something was selected.
- **Data safety:** a change made less than 0.6 s before a settings window opened was not written until the window closed, and save-on-hide could not write it meanwhile. A reload at that moment lost the nesting result. It is now written when the window opens. Nesting results, imports and Apply are now written at once instead of after the typing delay.
- The status bar never hid anything on small screens, because one rule was more specific than the responsive rules. On phones it pushed the machine button off screen. It now drops the cursor, shows a selection's size alone and the save state as its icon.
- The command palette highlighted a disabled command, so Enter did nothing. The highlight now starts on the first command that can run.
- On phones the language button is on Start again; it is hidden only inside the crowded workspace, where it stays in Edit → Options.

**Tests for this round**

- `tests/e2e/shell.spec.ts`: the frame, the property bar, the Properties sections, Ctrl+B, tooltips and flyouts, the status bar, and the six screen sizes.
- `tests/e2e/data-safety.spec.ts`: two Khmer documents, New, Open, Save As, undo, reload, and a second tab.
- `tests/e2e/shape-tool.spec.ts`: the Shape tool.
- `tests/unit/data-safety.test.ts`: the document store against an IndexedDB-like store with conflict checks, and saving around a settings window.

The older specs now reach every place the way a user would, through the view switch, the Properties sections and the menus (`tests/e2e/nav.ts`).
