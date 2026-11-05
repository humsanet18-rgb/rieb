import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { menuCommand, view } from './nav';

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(String(e)));
  return errors;
}

async function start(page: Page) {
  await page.goto('/');
  await expect(page.getByTestId('app')).toBeVisible();
  await page.getByTestId('lang').click();
  await expect(page.getByTestId('home')).toBeVisible();
}

const items = (page: Page) => page.getByTestId('design-canvas').locator('path.v-item');

/** Width × height in mm from the panel's live size, e.g. "212.4 × 120.0 mm". */
async function shownSize(page: Page): Promise<[number, number]> {
  const m = (await page.getByTestId('tt-size').innerText()).match(/([\d.]+)\s*×\s*([\d.]+)/)!;
  return [+m[1], +m[2]];
}

async function typeText(page: Page, text: string, height: number) {
  await page.getByTestId('tt-text').fill(text);
  await page.getByTestId('tt-height').fill(String(height));
  await page.getByTestId('tt-height').blur();
  await expect(page.getByTestId('text-preview')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
  await expect(page.getByTestId('tt-ref')).toHaveText(`${height.toFixed(2)} mm`);
}

test('the built-in Rieb CNC Khmer font loads and draws Khmer', async ({ page }) => {
  await start(page);
  const ok = await page.evaluate(async () => {
    await document.fonts.load('16px "Rieb CNC Khmer"', 'កខគឃង');
    return document.fonts.check('16px "Rieb CNC Khmer"', 'ក');
  });
  expect(ok).toBe(true);
  // The font file is served for outline extraction too.
  const res = await page.request.get('/fonts/RiebCNC-Khmer-Regular.ttf');
  expect(res.ok()).toBe(true);
  expect((await res.body()).subarray(0, 4).toString('hex')).toBe('00010000');
});

test('Text tool: Khmer text → reference height → convert → exact SVG, in a few steps', async ({ page }) => {
  const errors = watchErrors(page);
  await start(page);
  // New starts a document with the Text tool and its text box in Properties.
  await page.getByTestId('start-new').click();
  await expect(page.getByTestId('design-workspace')).toBeVisible();
  await expect(page.getByTestId('text-tool-panel')).toBeVisible();
  await expect(page.getByTestId('tool-text')).toHaveAttribute('aria-pressed', 'true');
  // Defaults: the built-in font, ក as the reference letter, 120 mm.
  await expect(page.getByTestId('tt-font')).toHaveValue('rieb-cnc-khmer');
  await expect(page.getByTestId('tt-glyph')).toHaveValue('ក');
  await expect(page.getByTestId('tt-height')).toHaveValue('120');
  await expect(page.getByTestId('tt-method')).toHaveClass(/ok/);
  // The property bar holds the same command: Convert to curves.
  await expect(page.getByTestId('pb-text.convert')).toBeVisible();

  await typeText(page, 'សួស្តី', 120);
  const [w, h] = await shownSize(page);
  expect(w).toBeGreaterThan(100);
  expect(h).toBeGreaterThan(120);
  await expect(page.getByTestId('text-preview-w')).toHaveText(`${w.toFixed(1)} mm`);

  await page.getByTestId('tt-convert').click();
  await expect(page.getByTestId('toast')).toContainText(/Text converted: \d+ pieces/);
  await expect(page.getByTestId('text-tool-panel')).toHaveCount(0);
  await expect(items(page)).toHaveCount(1);
  await expect(page.getByTestId('design-prop-kind')).toBeVisible();
  // The object's size is the previewed size.
  expect(Math.abs(+(await page.getByTestId('design-prop-w').inputValue()) - w)).toBeLessThan(0.1);

  // File → Export SVG writes the selected curves on a page of their own size.
  const [file] = await Promise.all([page.waitForEvent('download'), menuCommand(page, 'file', 'file.exportSvg')]);
  const svg = await readFile((await file.path())!, 'utf8');
  const sw = +svg.match(/width="([\d.]+)mm"/)![1], sh = +svg.match(/height="([\d.]+)mm"/)![1];
  expect(Math.abs(sw - w)).toBeLessThan(0.1);
  expect(Math.abs(sh - h)).toBeLessThan(0.1);
  expect(svg).toContain('<path');

  // Undo removes the text in one step; redo brings it back.
  await page.getByTestId('undo').click();
  await expect(items(page)).toHaveCount(0);
  await page.getByTestId('redo').click();
  await expect(items(page)).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('text curves can be edited again, joined, cleaned and sent to nesting', async ({ page }) => {
  const errors = watchErrors(page);
  await start(page);
  await page.getByTestId('start-new').click();
  await typeText(page, 'រៀបអក្សរ CNC\nកិច្ចការរចនាអក្សរខ្មែរ', 60);
  await page.getByTestId('tt-align-center').check();
  await expect(page.getByTestId('text-preview')).toHaveAttribute('data-status', 'ready');
  await page.getByTestId('tt-advanced').locator('summary').click();
  await page.getByTestId('tt-join').uncheck();
  await page.getByTestId('tt-convert').click();
  await expect(items(page)).toHaveCount(1);

  // Edit: the panel comes back with the text, and updating replaces the curves in place.
  // Edit text is on the property bar while text curves are selected.
  await page.getByTestId('pb-text.edit').click();
  await expect(page.getByTestId('tt-text')).toHaveValue('រៀបអក្សរ CNC\nកិច្ចការរចនាអក្សរខ្មែរ');
  await expect(page.getByTestId('tt-cancel-edit')).toBeVisible();
  await page.getByTestId('tt-height').fill('50');
  await page.getByTestId('tt-height').blur();
  await expect(page.getByTestId('tt-ref')).toHaveText('50.00 mm', { timeout: 30_000 });
  await page.getByTestId('tt-convert').click();
  await expect(page.getByTestId('toast')).toContainText('Text curves updated');
  await expect(items(page)).toHaveCount(1);

  // Shaping commands are on the property bar while curves are selected, as in CorelDRAW.
  await page.getByTestId('pb-vector.join').click();
  await expect(page.getByTestId('toast')).toContainText('joined');
  await page.getByTestId('pb-vector.clean').click();
  await expect(page.getByTestId('toast')).toContainText(/Clean|Nothing to clean/);
  await page.getByTestId('pb-vector.separate').click();
  await expect(page.getByTestId('toast')).toContainText(/Separated into \d+ pieces/);
  const pieces = await items(page).count();
  expect(pieces).toBeGreaterThan(10);

  // Send to production takes the pieces to Nest & Cut, where the next step nests them.
  await page.getByTestId('design-canvas').focus();
  await page.keyboard.press('Control+a');
  await page.getByTestId('pb-cnc.send').click();
  await expect(page.getByTestId('cut-pieces')).toHaveAttribute('data-state', 'done');
  await page.getByTestId('next-step').click();
  await expect(page.getByTestId('cut-nesting')).toHaveAttribute('data-state', 'done', { timeout: 60_000 });
  await view(page, 'design');
  await expect(items(page)).toHaveCount(pieces);
  expect(errors).toEqual([]);
});

test('missing letters are named, not silently dropped', async ({ page }) => {
  await start(page);
  await page.getByTestId('start-new').click();
  await page.getByTestId('tt-text').fill('ក你');
  await expect(page.getByTestId('tt-error')).toContainText('你', { timeout: 30_000 });
  await page.getByTestId('tt-convert').click();
  await expect(page.getByTestId('tt-error')).toContainText('你');
  await expect(items(page)).toHaveCount(0);
});

for (const [width, height] of [[1920, 1080], [1440, 900], [1366, 768], [1024, 768], [768, 1024], [390, 844], [360, 800]] as const) {
  test(`Text tool fits without sideways scrolling at ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await start(page);
    await page.getByTestId('start-new').click();
    await expect(page.getByTestId('text-tool-panel')).toBeVisible();
    await page.getByTestId('tt-text').fill('សួស្តី');
    await expect(page.getByTestId('text-preview')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
    await expect(page.getByTestId('tt-convert')).toBeInViewport();
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(wide).toBeLessThanOrEqual(0);
  });
}
