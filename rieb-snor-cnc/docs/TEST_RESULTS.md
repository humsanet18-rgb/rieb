# Test results

Run on 2026-11-01 on Windows 11 with Node 24.13, against the production build, with the Content Security Policy and service worker active. The first section is for the local build. The live checks of 2026-11-02 follow it.

## 2026-11-07, afternoon: leaving with typed rows, and uploaded fonts after a reload

| Check | Command | Result |
| --- | --- | --- |
| Type check, strict | `npx tsc --noEmit -p .` | No errors |
| Lint | `npm run lint` | No errors |
| Production build | `npm run build` | Succeeds. The main chunk is over 900 kB, as before this change |
| Unit and integration | `npx vitest run` | 359 passed, 22 files |
| Browser, Chromium, every spec but the screenshot group | `npx playwright test --project=chromium --grep-invert "screenshots"` | 122 passed, run in three parts |
| Browser, WebKit, the two changed specs | `npx playwright test --project=webkit tests/e2e/text-batch.spec.ts tests/e2e/text-tool-rows.spec.ts` | 11 passed |

- **Leaving with typed rows:** the browser now asks before a reload or a closed tab drops rows with text in them. The reload test checks that the question is asked, then leaves anyway and finds the rows gone.
- **Uploaded fonts:** an uploaded font's id now comes from a SHA-256 fingerprint of the file. The same file uploaded after a reload finds the styles saved with it, and is listed once however often it is chosen. A different file still never gets the old id. The e2e test that expected a re-upload to stay missing now expects the style to find the font again.
- The 3 screenshot tests were left out so the images in `docs/screenshots/` were not regenerated. Firefox was not run. The 3 known WebKit failures were not re-checked.

## 2026-11-07: one frame for the whole app

| Check | Command | Result |
| --- | --- | --- |
| Type check, strict | `npx tsc --noEmit -p .` | No errors |
| Lint | `npm run lint` | No errors |
| Production build | `npx vite build` | Succeeds |
| Unit and integration | `npx vitest run` | 302 passed, 21 files |
| Browser, Chromium, at commit 6be12ee (2026-11-05) | `npx playwright test --project=chromium` | 114 passed, in 7.9 minutes |
| Browser, Chromium, with the fixes below | `npx playwright test --project=chromium` | 113 passed, 1 failed on its time limit, in 26.9 minutes |
| The failed test, with a longer limit | `npx playwright test --project=chromium -g "every enabled menu command" --repeat-each=3` | 3 passed |

- WebKit and Firefox were not run for this round, so the 3 known WebKit failures below are not re-checked.
- **The 1 failure:** *every enabled menu command runs without an error* walks every command in the app against one 90-second limit.
  - It stopped on the limit with no assertion or step failure. Its last snapshot shows Help, the last of the nine menus, as the active one.
  - Run alone before the change, it passed 2 of 3 times. The machine had 851 MB of 7885 MB of memory free at that point.
  - The test now calls `test.slow()`, which makes the limit 270 seconds. Each step keeps its own timeout, so a hang still fails.
  - The full suite was not run again after this one-line test change.
- **Third screenshot pass:** 11 screens at 1920×1080, 1366×768, 1024×768, 768×1024, 390×844 and 360×800, in Khmer light and English dark. There were no page or console errors. It found these defects, all fixed:
  - The Text tool's size summary broke between width and height, and the height was hidden. The size now has its own row.
  - The Text tool's alignment buttons sat at the left of a full-width bar. They now share the width evenly.
  - A field brought into view in Properties could land behind the sticky Convert to curves button. The panel now leaves room for it.
  - The Units field in Options was half the width of the other fields.
  - On the Start screen at 360 px, the open document's name was squeezed to "N…". Its labels now wrap to a second row.
- These fixes were re-captured or measured on the affected screens only, not across all 66 images per language again.

## 2026-11-04: one dock on the left

| Check | Command | Result |
| --- | --- | --- |
| Type check, strict | `npm run typecheck` | No errors |
| Production build | `npm run build` | Succeeds |
| Unit and integration | `npm test` | 285 passed, 19 files |
| Browser, Chromium and WebKit | `npm run test:e2e` | 204 passed, 4 failed (all WebKit). One was fixed and passes in both browsers now; the other 3 are the known WebKit failures below |

- **Fixed:** at 1440 px the app's name beside the logo was hidden, so the Battambang font was never loaded and WebKit's font check failed. The name now shows from 1440 px.
- **Known WebKit failures, unchanged:** the same 3 tests that already failed at commit 0946763 (see the round below): *restores the project after a reload*, *every enabled menu command runs*, and *machine window: guarded Escape*. They pass in Chromium.
- New `tests/e2e/dock.spec.ts`, 8 tests, which pass in Chromium and WebKit. They check:
  - no right-hand sidebar;
  - every rail item opens its own panel;
  - the drawing is kept while switching;
  - the canvas widens when the panel folds;
  - search and tooltips;
  - the bottom bar;
  - no horizontal overflow at 1280, 820 and 390 px.
- The top bar was measured at 360 to 1680 px in Khmer and English and does not overflow at any of these widths.

## 2026-11-03, evening: master redesign round 1

| Check | Command | Result |
| --- | --- | --- |
| Type check, strict | `npx tsc --noEmit -p .` | No errors |
| Production build | `npm run build` | Succeeds |
| Unit and integration | `npx vitest run` | 285 passed, 19 files |
| Browser, Chromium | `npx playwright test --project=chromium` | 94 passed and 2 failed in the full run. The 2 were fixed, then `redesign.spec.ts` and `workspace.spec.ts` were run again: 17 of 17 passed |

- **The 2 failures:** at 390 and 360 px wide, the new Settings category bar ran past the screen edge. It scrolls sideways, like the Shop tab bar, and is now marked as a scrolling strip, which is what the screen-size test allows.
- WebKit and Firefox were not run for this round.
- New unit tests:
  - `arrange.test.ts`: reading order, gaps, equal height, row wrapping, drawing order, and project thumbnails.
  - `checks.test.ts`: a dot inside an O is not an overlap; open lines and Close; tiny pieces, repeated outlines and Clean; overlapping and crossing groups and Join.
  - A units test in `design-commands.test.ts`.
- New browser tests:
  - `workspace.spec.ts`:
    - Arrange letters: preview without moving, then Apply, then one undo.
    - Settings categories change the same settings as Options.
    - Measure in mm and cm, adding nothing.
    - Check before cutting: each fix, and one undo.
  - `fonts.spec.ts`:
    - Font Studio.
    - cm units.
    - Home thumbnails and recent fonts.

## 2026-11-03, later: all Khmer fonts

| Check | Command | Result |
| --- | --- | --- |
| Type check, strict | `npx tsc --noEmit -p .` | No errors |
| Unit and integration | `npx vitest run` | 274 passed, 17 files. New: every one of the 98 bundled fonts opens, has the Khmer letters, sets សួស្តី with its own outlines, and has its licence notice |
| Browser, Chromium | `npx playwright test --project=chromium` | 89 passed |

- WebKit was not run again for this change.
- New `tests/e2e/fonts.spec.ts`:
  - The text box and the reference-letter box switch to the chosen font.
  - A bundled font loads when chosen, gives exact outlines, and converts.
  - Reading the computer's fonts lists only fonts with Khmer letters, and the chosen one converts with exact outlines.
  - The test stands in for Chrome's font access with a fake font list, because the real permission prompt cannot be answered in an automated browser.

## 2026-11-03: Text tool, Quick job, CorelDRAW-style workspace

Local production build, Windows 11. The earlier sections below are older runs.

| Check | Command | Result |
| --- | --- | --- |
| Type check, strict | `npx tsc --noEmit -p .` | No errors |
| Production build | `npm run build` | Succeeds |
| Unit and integration | `npx vitest run` | 271 passed, 16 files |
| Browser, Chromium | `npx playwright test --project=chromium` | 87 passed (86 in the full run; the 87th passed alone after its test was fixed, see below) |
| Browser, WebKit | `npx playwright test --project=webkit` | 84 passed, 3 failed |

- **WebKit failures: these 3 tests already failed at commit 0946763.** They were run on that commit in a separate worktree and failed there too, so they are not caused by this work. Their cause is not yet known.
  - restores the project after a reload and survives undo
  - every enabled menu command runs without an error
  - machine window: guarded Escape, focus kept inside and returned, verification
- **Firefox** was not run. Its browser cannot be installed on this computer.
- **Bug found and fixed:** pressing Enter in a property-bar number field saved the change twice, which cost two undo steps for one change. Enter now leaves the field and the change is saved once. The test checks that a single undo is enough.
- **Test fixed:** *manual mode moves a piece by dragging* clicked at (700, 20) to leave the number fields. That point now holds a job-step button in the top bar and opened the export window. The test now leaves the field without clicking. It passed 1 of 1 after the fix, and failed 3 of 3 before it.
- New tests: `tests/e2e/workspace.spec.ts` covers the toolbox flyouts, the property bar and the Options window. `text-tool.spec.ts` and `quick.spec.ts` cover the Text tool and the Quick job, including 6 and 7 screen sizes.

## Final build

| Check | Command | Result |
| --- | --- | --- |
| Type check, strict | `npx tsc --noEmit -p .` | No errors |
| Production build | `npm run build` | Succeeds. Main script 459 kB, 136 kB gzipped |
| Unit and integration | `npm test` | 195 passed, 9 files, 79 s |
| Browser, Chromium | `npm run test:e2e` | 31 passed |
| Browser, WebKit (Safari engine) | `npm run test:e2e` | 31 passed |
| Dependency audit, all | `npm audit` | 0 vulnerabilities |
| Dependency audit, production | `npm audit --omit=dev` | 0 vulnerabilities |
| Browser, Firefox | `npm run test:e2e:firefox` | **Not run.** Windows blocks the test browser from starting (`spawn UNKNOWN`) |
| Real Mach3 or machine | none | **Not run** |
| Real phone or tablet | none | **Not run.** Sizes were set in desktop browsers |
| Screen reader | none | **Not run** |
| Printing on paper | none | **Not run** |

The browser suite passed 62 of 62 twice in a row on the final build.

## Live sites, 2026-11-02

Commit `cbb4cb3` was pushed to `main`. Both sites then served the same main script as the local build, `assets/index-cp3n_dMp.js`.

| Check | Site | Result |
| --- | --- | --- |
| Full browser suite, first run | Vercel | 58 of 62 passed, 4 failed |
| The 3 failing tests, repeated 5 times in Chromium and WebKit, after the test fix | Vercel | 30 of 30 passed |
| Backup test after the test fix | Local build, Chromium | Passed |
| Security headers | Vercel | Strict-Transport-Security, X-Content-Type-Options, X-Frame-Options and Referrer-Policy present |
| Opens, Shop screen shows, service worker active, no console errors | GitHub Pages | Passed. Short check only, the full suite was not run here |
| Vercel dashboard | Vercel | **Not checked.** It needs the owner's sign-in |

The full suite was not run again after the test fix. The 58 tests that passed and the 3 repeated tests cover all 31 in each browser, but not in one single run.

The 4 failures in the first run:

| Failure | Browser | Cause |
| --- | --- | --- |
| Project backup restores in a clean browser | Chromium, WebKit | **Test mistake.** The test had `http://localhost:4173` written into it, so it could not reach the live site. Fixed |
| Imports, nests, validates and exports real files | Chromium | A download reported as cancelled (`download.path: canceled`). **Cause not proven** |
| Quotation and invoice PDFs download | Chromium | The same error. **Cause not proven** |

The two cancelled downloads did not repeat in 12 more runs of each test, 6 in each browser. They happened only when the whole suite ran in one pass. That may mean the computer was busy, but this was not shown, so a real problem with downloads is not ruled out.

## Failures seen during the work

Every failure below is listed, including those that did not repeat.

| Test run | Failure | Outcome |
| --- | --- | --- |
| First shop run | 7 of 14 shop tests failed | Test mistakes: an ambiguous selector, a click on a table row instead of its link, an archive step that waited for a dialog that does not exist. Real bugs found: top bar off-screen, page sideways scroll, amount columns collapsed onto each other because they shared a CSS class name with the step number badges. All fixed |
| Second shop run | 5 of 14 failed | Top bar wrapping and hidden table headers. Fixed. A closed menu was also wrongly counted as off-screen, so the test now opens the menu and checks it for real |
| One full browser run, on a build before the last fixes | 4 of 62 failed, 41 passed, the rest did not run: Chromium keep-position test (a step did not open in time), WebKit editor test (a text check), and two WebKit tests where the Playwright worker process died with code 3221225794 | **Cause not proven.** That code is the Windows error for a process failing to start. Other work was running on the computer. None repeated in two later full runs on the final build |

An earlier full run in this project also saw the WebKit editor test fail once and then pass. Treat that test as possibly unreliable on this computer. If it fails on another computer, investigate it rather than rerunning.

## What the new tests cover

Unit (33 tests in `tests/unit/shop.test.ts`):

- Money parsing and printing, including values that drift in floating point.
- Totals with discount and tax, discounts above the subtotal, fractional quantities.
- Status flow, timestamps, refused steps.
- Late work, finished late, queue order, order numbers.
- Stock as a sum of moves, low stock, archived material.
- Overview and report by period.
- Backup reminder, CSV quoting and formula guard.
- Backup files: round trip, wrong format, wrong version, broken references, repeated ids and numbers, bad values.

Browser (`tests/e2e/shop.spec.ts`, in Chromium and WebKit):

- A job from customer to order, payment, foam, production, expense, report, CSV and dashboard, then a reload, with no console errors.
- Validation errors keep what was typed.
- Duplicate customers refused, archiving keeps orders.
- Unique order numbers across copy and cancel.
- Corrections: payment removal, queue reorder, stock count, customer edit and restore.
- An order linked to a cutting project opens it.
- Quotation, invoice and report PDFs.
- Backup, a refused bad file that changes nothing, and restore.
- Second tab updates, and a stale save is refused with no silent overwrite.
- Khmer labels.

Screen sizes 360, 390, 768, 1024, 1366 and 1920 px: the cutting screen, layer menu, EDITOR, order detail and all eight Shop tabs were checked for sideways scroll and for controls past the screen edge, with long customer and job names.

## Checked by eye

A Khmer invoice PDF: Khmer text rendered correctly, and the sums were right (102 − 2 + 10% tax = 110). The dashboard and order detail at 1366 px, and the orders list at 390 px.

## Not covered

- Filling the time estimate from the open project.
- Storage full or blocked. The save error path exists and shows a message, but no test forces it for shop records.
- Very large record counts. The tests use a handful of records.
- The full browser suite on GitHub Pages.
