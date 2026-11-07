# Known limitations

## Not tested

| Area | Status | What to do |
| --- | --- | --- |
| Real Mach3 and a real machine | **Never run.** TAP files were compared with FCNC output and parsed by the app's own checker. Nothing has moved a machine. | Load a file in Mach3, dry-run with the wire cold, then cut a scrap test |
| Firefox | **Not run.** Windows refused to start the Playwright Firefox build on the test computer (`spawn UNKNOWN`). That block was left in place. | Run `npm run test:e2e:firefox` on another computer |
| Safari (WebKit) | **3 tests fail, cause unknown:** *restores the project after a reload*, *every enabled menu command runs* and *machine window: guarded Escape*. They pass in Chromium. WebKit was last run on 2026-11-04, not for the 2026-11-07 round. See [TEST_RESULTS.md](TEST_RESULTS.md). | Use Chrome or Edge. Before relying on Safari, check reload, the menus and Escape in the Machine window by hand |
| Real iPad or Android tablet | Not run. Tablet width was checked in desktop browsers. Pinch zoom is written but has no automated test, and manual dragging was only tested with a mouse. | Try it on a real tablet |
| Real public hosting | Live on Vercel, which sends the headers, and on GitHub Pages, which does not. Automated tests run on the local preview server. | Use the Vercel address, as in [DEPLOYMENT.md](DEPLOYMENT.md) |
| Files from other software | SVGs were tested from CorelDRAW and hand-written cases. Illustrator and Inkscape exports were not tried. | Check the import report on the first few files |

## Machine and safety

- This app does not guarantee that G-code is safe. Validation compares the file with your settings. It knows nothing about your wire, foam, clamps or the actual machine zero.
- F and S defaults come from the sample files. They are not recommendations.
- No kerf compensation. The wire follows the drawn outline, matching what FCNC did on the sample files, so real letters come out slightly smaller by half the kerf on each side. Adding an offset would change every toolpath, so it needs a test on the real machine first.
- Only straight `G1` moves are written, and curves are flattened to short lines within about 0.04 mm. This matches the FCNC files, not arcs or a machine-specific dialect.
- No lead-in or lead-out tuning, and no control of where on a contour the wire enters beyond the nearest point.
- Bridges cut through the foam by design. They leave a wire-width slit in the leftover sheet and, where a bridge enters a hole, a slit through the letter body.
- Playback and the EDITOR show the path data at the F rate. They do not model acceleration, wire lag or heat, and estimated time is simply length divided by F.
- Cutting row by row walks back along lines already cut before crossing to the next row. Those moves pass through the kerf again, which can widen it slightly on some foams. On the real 111-piece job this was 4.8 m of 82.6 m. Check the result on scrap.
- With "return to the start point" off, the file ends with the wire inside the foam, and the operator has to free it.
- If the "top corners" clamp option is used, the wire starts just beyond the clamp, and the operator must set machine zero so the head clears it.

## Nesting

- "Best Found Layout" means the best result found in the search time. It is not proven optimal, and two runs can differ.
- Nesting works on a raster grid, not exact no-fit polygons. Layouts are safe (measured gaps are never below the setting), but a little material is lost. A piece needs about 5 mm of slack against the usable sheet. For example, a 979 × 459 mm piece fits a 984 × 464 mm usable area, while an exact 984 × 464 mm piece is reported as unplaced.
- Only the angles offered in step 4 are used; arbitrary rotation needs manual mode.
- Same-height rows use more foam than automatic nesting: 5 sheets instead of 4 on the real 111-piece job. Letters stay upright and rotation settings are ignored.
- A row is limited to the top half of the row above, so an unusually tall letter can still share height with the next row. Cutting order then treats them as one row.
- In manual mode nothing stops a piece being dragged into a bad position. The validator flags it, and export stays blocked until it is fixed.
- A piece moved in manual mode is not re-nested. Generating again replaces the manual work, though the earlier layout stays in the list.

## SVG import

- Clip paths and masks are not applied; the full shape is used, with a warning.
- Filters, gradients, markers and patterns have no effect on geometry.
- Text must be converted to curves. It is reported and skipped.
- CSS support covers tag, class, id and `*` selectors. Other selectors are reported, not applied.
- Shapes that only have a stroke are treated as outlines, and stroke width is ignored.
- Any rectangle-like shape covering 90% of the page is treated as a frame and skipped, with a warning in the import report. A real, page-sized plain rectangle would have to be drawn smaller than 90% of the page, or the page made larger.
- Crossing shapes are reported but not welded. Fix them in CorelDRAW.
- An island inside a hole is a separate piece of foam, so nesting may place it anywhere.
- Limits: 20 MB per file, 200,000 elements, 2,000,000 points, and `<use>` depth 8.

## Khmer Text tool

- Exact outlines come only from font files the app can read: the bundled fonts (Rieb CNC Khmer, Khmer OS Content and 98 openly licensed Khmer fonts), fonts read from the computer with **Use all fonts on this computer**, and uploaded .ttf or .otf files.
  - Reading the computer's fonts works only in Chrome and Edge on a desktop computer, and the browser asks once for permission. Other browsers and phones offer installed fonts by name only; those, and .woff or .woff2 uploads, are traced from the screen. The panel says so, and the result is approximate.
  - Fonts with no licence, "All rights reserved", "free for home use only" or Microsoft licences are not bundled, because the app is a public website. They can be used on the computer they are installed on, as above. See [FONT.md](FONT.md).
  - A bundled font is downloaded the first time it is chosen (about 50–900 kB). It works offline after that, not before.
  - On a 40 mm test the trace stayed within 0.5 mm of the true outline, with the area within 2 %.
- The Text tool keeps the settings each text was made from, so it can be edited again.
  - Join, Separate and Clean make ordinary curves, so **Edit text** is no longer offered on the result.
  - Moving keeps the text. A resize or rotation does not survive an edit, because the edit rebuilds the curves from the reference height.
- Letter spacing is added only between whole clusters, so a consonant keeps its coeng and vowels. Kerning comes from the font.
- Only left-to-right text is supported. Mixed Khmer and Latin works. Right-to-left scripts do not.
- Khmer OS Content has one weight, so Khmer headings are not bold. Size and colour mark them instead.
- Joining uses a Clipper union with a 0.002 mm clean-up. Separate keeps each outer outline with its own holes. It does not break a letter into strokes.

### Rows and saved styles

- Rows are kept in memory only. They are never saved, and they clear on **New job**, on a new or opened document, and after converting or **Add all**.
  - Closing the Khmer text window asks first when converted rows have not been added.
  - Reloading the page or closing the tab while a row has text in it makes the browser ask first. Leaving anyway loses the rows.
- A row holds up to 300 characters. A row height outside 5–1000 mm is not taken, and the row keeps the height it had.
- There are at most six saved styles. They are kept in this browser only. Project files and backups do not carry them, so another computer, another browser or cleared browser data starts again with the three default styles.
- A style has a font, a reference letter of 1 to 4 characters, a height, an alignment and a line gap. It has no letter spacing. Rows always convert with spacing 0 and joined outlines.
  - For other spacing or separate letters, use the one-text form. Text curves made by **Several kinds** on the page can be opened with **Edit text** afterwards and changed there.
  - Rows added from the Khmer text window go straight into the project's designs, which cannot be opened as text again.
- When a style or row uses a font that is not available, its rows are blocked. Another font is never put in its place.
- An uploaded font lasts for one session. After a reload, a style that used it shows the font as missing until the same file is uploaded again, and then the style finds it. A different file never takes its place.
  - On a page served over plain `http` (not `localhost`), the browser cannot fingerprint the file. There, choose the font in the style again after uploading it.
- Adding is all or nothing. **Add all** waits until every typed row has a valid result, so one bad row holds back the whole batch.
  - In the Text tool, **Convert to curves** with several rows is all or nothing too. If one row fails, is stopped or is changed while converting, nothing lands on the page, and the rows stay to be fixed.

## Project storage

- Projects are stored in this browser on this device. Clearing browser data deletes them, and a private window may not keep them. Export a backup.
- A project stores imported geometry, not the original SVG file.
- Machine profiles are stored per browser. A backup carries only the profile the project uses.
- Undo covers project changes in the current session only, up to 40 steps. It is not saved. Opening or starting another document clears it. **Save As** moves it to the new copy.
- Two tabs on one document do not overwrite each other. The second tab to save is refused and shows **This document was changed in another tab**, with **Keep mine as a copy** or **Open the other version**. A tab does not see the other tab's changes until then, so keep one tab per document.

## Shop records

- There is no login, no roles and no server, by the owner's choice. Anyone using this browser can see and change the records, and the activity list cannot say who made a change.
- Records live in one browser at one web address. Vercel and GitHub Pages hold separate records. Clearing browser data deletes them, and the browser may evict them under disk pressure even after the app asks to keep them. Save backup files.
- A backup file is plain text and contains customer details. It is not encrypted.
- One currency per shop, locked once records exist. Old amounts do not convert.
- Orders cannot be deleted, only cancelled. A cancelled order keeps its payments until you remove them, and those payments still count as received.
- Lowering an order's price below what was paid shows a negative balance. Refunds are recorded by removing a payment.
- Stock is what you record. Cutting a job does not reduce it, because the app cannot know which foam was used.
- Reports count money by date paid and foam by date recorded. This is a workshop summary, not accounting or tax software.
- The activity list keeps the latest 500 entries.
- On phones the card layout has no column sorting. Search and filters still work.
- All records load into memory together. This is fine for thousands of orders, not for hundreds of thousands.

## Other

- The PDF report uses page images, so its text cannot be selected or searched. This was chosen so Khmer always renders correctly without embedding font subsets.
- Phone-width screens work, and the Shop screens suit them well, but nesting and the canvas are meant for desktop and tablet.
- Screen-reader use has labels throughout but has not been tested with an actual screen reader.
- The app is not installable as a desktop program, by design. It can be added to a home screen as a PWA.

## Design tools added in November 2026

- **Shape tool (F10)** edits the nodes of one curve. It works only when that curve is the one selected object, and is not locked, hidden or on a locked layer. A curve inside a group cannot be edited: ungroup it first (Ctrl+U).
  - Nodes can be moved, nudged, added and deleted, and segments made straight or curved. There are no smooth or symmetrical nodes. A handle moves on its own, so dragging one handle of a smooth node makes a corner.
  - Nodes cannot be broken apart or joined, and an open line cannot be closed.
  - The first change turns a shape or text curves into plain curves. A rectangle with a moved corner is no longer a rectangle, and **Edit text** is no longer offered.
  - Deleting nodes until a closed outline has two left turns it into an open line, which **Check before cutting** reports.
- **No ruler guides.** Guides cannot be dragged out of the rulers.
- **Snapping** is to the grid only, not to other objects, their nodes or the page edges.
- **Arrange letters** moves top-level objects. A vowel or subscript that is a separate object moves on its own, so group a letter's parts first (Ctrl+G). Text converted in one go is one object and moves as one.
- **Units** cover design, text and page sizes. Production screens (sheet, nesting, toolpath, G-code, machine) stay in mm, as the TAP file is.
- **Check before cutting** checks the drawing only: open lines, specks under 0.5 mm², repeated outlines, and separate objects that overlap. It does not know the wire, kerf or machine limits; those are checked in the toolpath and G-code steps. On objects with millions of edge pairs, the overlap test checks corners only, so two shapes that cross without either holding a corner of the other can be missed.
- **Project thumbnails** are saved with the project list the next time a project is saved. Projects not opened since show a file icon until then. A very detailed page shows its largest outlines only.
