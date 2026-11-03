# Feature inventory

Status words: **Working** means an automated test exercises it. **Partly tested** means it exists but a real-world part was not exercised.

## Cutting (existing, kept)

| Feature | Screen | Status |
| --- | --- | --- |
| SVG import with report | Step 1 | Working. Tested with CorelDRAW and hand-written files |
| Design list, copies, rotation lock | Step 2 | Working |
| Sheet, margin, clamp corners, start box | Step 3 | Working |
| Free nesting, keep positions, manual moves | Step 4 | Working |
| Same-height rows, arrange by width or height | Step 4 | Working |
| Machine profiles (F, S, M5, limits) | Step 5 | Working |
| Single wire stroke, cut order choices | Steps 4 to 6 | Working |
| Validation of bounds, joins, clamps, gaps, format | Step 6 | Working |
| TAP, SVG, ZIP, project backup, PDF report | Step 7 | Working. TAP has not been run on Mach3 |
| EDITOR playback and G-code line tracking | EDITOR | Working |
| Autosave, undo, redo, project list | Top bar | Working |
| Khmer and English, light and dark | Top bar | Working |
| Offline use | All | Working in Chromium. Partly tested elsewhere |

## Design workspace: text, curves and layout (added 2026-11-03)

| Feature | Where | Status |
| --- | --- | --- |
| Built-in **Rieb CNC Khmer** font: UI font for Khmer characters and the Text tool default | All | Working. Unit test reads the names, licence and shaping tables; e2e checks `document.fonts` |
| Text tool: type, font, reference letter and height, alignment, line spacing, live preview at real size | Design, toolbox **T** (F8), Home | Working |
| Exact glyph outlines with full Khmer shaping (HarfBuzz) for the built-in font and .ttf/.otf uploads | Text tool | Working. Reference height exact to 0.01 mm in tests |
| Tracing fallback for system and .woff fonts, labelled as approximate | Text tool | Working. Measured within 0.5 mm of the true outline at 40 mm |
| Convert to curves (Ctrl+Q), one undo step; Edit text again | Text tool, Object panel | Working |
| Letter spacing, join overlapping parts (Advanced) | Text tool | Working |
| Names missing letters instead of dropping them | Text tool | Working |
| Join curves (Ctrl+J), Separate pieces (Ctrl+Shift+K), Clean curves, Select all curves | Toolbox, Path menu, Object panel | Working |
| Arrange in rows, Align and distribute section | Toolbox, Arrange menu, Object panel | Working |
| Export the selection as SVG at its real size | Object panel | Working. e2e compares the file's mm size with the preview |
| Nesting panel in Design: sheet, gap, arrangement, clamps, Send & nest | Toolbox, CNC menu | Working |
| Toolbox grouped as Design, Typography, Vector, Layout, Draw | Design | Working |
| Six job steps (Create, Convert, Arrange, Nest, Validate, Export) and a Next action button | Top bar | Working |
| The six-step text window | Dock, Text menu, Text tool → Advanced | Kept, and also uses exact outlines now |

## Shop (added by this work)

| Feature | Screen | Status |
| --- | --- | --- |
| Summary cards from real records | Dashboard | Working |
| Alerts for late work, low stock and old backups | Dashboard | Working |
| Customers: add, edit, search, sort, archive, restore, order history, duplicate check | Customers | Working |
| Orders: items, discount, tax, due date, notes, machine, assigned person | Orders | Working |
| Order numbers from a counter that is never reused | Orders | Working |
| Status flow from quote to delivered, or cancelled | Orders | Working |
| Copy an order as a new quote | Orders | Working |
| Link an order to a cutting project and open it | Orders | Working |
| Estimate from the open project's wire length and feed | Orders | Partly tested. The code runs only with a built toolpath, and no test covers it |
| Cutting queue, start, finish, reorder, history, estimated and actual minutes | Production | Working |
| Foam materials, stock in, stock out, count correction, history, low stock tag | Foam stock | Working |
| Record foam used on an order, refused above the stock count | Orders | Working |
| Payments, overpayment refused, balance, removal | Orders, Money | Working |
| Expenses | Money | Working |
| Who owes money | Money | Working |
| Quotation and invoice PDF, in Khmer | Orders | Working. An invoice was checked by eye on screen. Not printed on paper |
| Reports by date, CSV for Excel, report PDF | Reports | Working |
| Shop details, currency, default tax | Shop settings | Working |
| Backup and restore with full checking | Shop settings | Working |
| Activity list of every change | Dashboard, Shop settings | Working |
| Warning when a second tab changed the records | All Shop screens | Working |

## Not present on purpose

The app has no login, roles, server, online database, messaging or online payment, because the owner chose to keep records on this device. See [MISSING_FEATURES.md](MISSING_FEATURES.md).
