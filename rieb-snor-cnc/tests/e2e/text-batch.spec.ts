import { expect, test, type Page } from '@playwright/test';
import { join } from 'node:path';
import { goTo } from './nav';

const fontFile = join(process.cwd(), 'public', 'fonts', 'RiebCNC-Khmer-Regular.ttf');

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(String(e)));
  return errors;
}

async function start(page: Page) {
  await page.goto('/');
  await page.getByTestId('lang').click();
  await expect(page.getByTestId('home')).toBeVisible();
}

const row = (page: Page, i: number) => page.getByTestId(`text-input-${i}`);
const rows = (page: Page) => page.locator('[data-testid^="text-input-"]');

/** Types the rows, each in its style, with Enter and the row buttons the way an operator would. */
async function typeRows(page: Page, list: [string, string][]) {
  for (let i = 0; i < list.length; i++) {
    if (i > 0) await row(page, i - 1).press('Enter');
    else await row(page, 0).click();
    await expect(row(page, i)).toBeFocused();
    await page.keyboard.insertText(list[i][0]);
    await page.getByTestId(`text-preset-${i}`).selectOption(list[i][1]);
  }
}

async function convert(page: Page) {
  await page.getByTestId('text-convert-all').click();
  await expect(page.getByTestId('text-review')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('text-add-all')).toBeEnabled({ timeout: 60_000 });
}

const JOB: [string, string][] = [['ហាងលក់', 'heading'], ['គ្រឿងសង្ហារិម', 'subtitle'], ['ភ្នំពេញ', 'small']];

test('three rows in three styles become three designs in one step, and one undo takes them out', async ({ page }) => {
  const errors = watchErrors(page);
  await start(page);
  await goTo(page, 'text');
  await expect(row(page, 0)).toBeFocused();
  await expect(page.getByTestId('text-step-3')).toHaveAttribute('data-state', 'waiting');

  await typeRows(page, JOB);
  await expect(rows(page)).toHaveCount(3);
  // Enter on a blank last row does not pile up blank rows.
  await page.getByTestId('text-add-row').click();
  await expect(row(page, 3)).toBeFocused();
  await row(page, 3).press('Enter');
  await expect(rows(page)).toHaveCount(4);

  // The live stage shows every row in its own font, with its own reference size.
  await expect(page.getByTestId('text-live-0')).toHaveCSS('font-family', /RC moul-400/);
  await expect(page.getByTestId('text-live-1')).toHaveCSS('font-family', /RC battambang-700/);
  await expect(page.getByTestId('text-live-2')).toHaveCSS('font-family', /RC battambang-400/);
  await expect(page.getByTestId('ref-bar')).toHaveCount(3);
  await expect(page.getByTestId('text-stage')).toContainText('“ក” = 200 mm');
  await expect(page.getByTestId('text-stage')).toContainText('“ក” = 60 mm');

  await convert(page);
  await expect(page.getByTestId('text-curves')).toBeVisible();
  await expect(page.getByTestId('text-review').locator('.review-row')).toHaveCount(3);
  for (const [i, h] of [[0, 200], [1, 120], [2, 60]]) {
    await expect(page.getByTestId(`text-stats-${i}`)).toBeVisible();
    expect(Math.abs(parseFloat(await page.getByTestId(`text-ref-${i}`).innerText()) - h)).toBeLessThan(1);
    expect(+(await page.getByTestId(`text-pieces-${i}`).innerText())).toBeGreaterThan(0);
  }

  // One SVG per row, or all of them in one.
  const [one] = await Promise.all([page.waitForEvent('download'), page.getByTestId('text-row-svg-1').click()]);
  expect(one.suggestedFilename()).toBe('khmer-text-120mm.svg');
  const [all] = await Promise.all([page.waitForEvent('download'), page.getByTestId('text-svg-all').click()]);
  expect(all.suggestedFilename()).toBe('khmer-text-all.svg');

  await page.getByTestId('text-add-all').click();
  await expect(page.getByTestId('toast')).toContainText('Added 3 texts');
  await expect(page.getByTestId('text-modal')).toHaveCount(0);
  await expect(page.getByTestId('ins-toggle-nesting')).toHaveAttribute('aria-expanded', 'true');
  await goTo(page, 'import');
  await expect(page.getByTestId('design-list').locator('li')).toHaveCount(3);

  await page.keyboard.press('Control+z');
  await expect(page.getByTestId('design-list').locator('li')).toHaveCount(0);

  // The window is ready for the next job.
  await goTo(page, 'text');
  await expect(rows(page)).toHaveCount(1);
  await expect(row(page, 0)).toHaveValue('');
  expect(errors).toEqual([]);
});

test('after a reload the window opens empty, and nothing typed is left in storage', async ({ page }) => {
  await start(page);
  // A browser that used the old version still holds a draft with old text.
  await page.evaluate(() => localStorage.setItem('rieb-snor.text', JSON.stringify({ v: 2, doc: 'x', text: 'អក្សរចាស់', fontId: 'moul-400', refGlyph: 'ក', refHeight: 77, align: 'center', lineGap: 20 })));
  await page.reload();
  await expect(page.getByTestId('app')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('rieb-snor.text'))).toBeNull();

  await goTo(page, 'text');
  await expect(rows(page)).toHaveCount(1);
  await expect(row(page, 0)).toHaveValue('');
  await typeRows(page, [['ពាក្យសម្ងាត់', 'small'], ['ពាក្យទីពីរ', 'subtitle']]);
  await convert(page);

  // Rows are never stored, so the browser asks before the page is left with typed rows. Leaving anyway drops them.
  let asked = '';
  page.once('dialog', d => { asked = d.type(); void d.accept(); });
  await page.reload();
  expect(asked).toBe('beforeunload');
  await expect(page.getByTestId('app')).toBeVisible();
  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }));
  expect(stored).not.toContain('សម្ងាត់');
  expect(stored).not.toContain('អក្សរចាស់');
  expect(await page.evaluate(() => localStorage.getItem('rieb-snor.text'))).toBeNull();

  await goTo(page, 'text');
  await expect(rows(page)).toHaveCount(1);
  await expect(row(page, 0)).toHaveValue('');
  await expect(page.getByTestId('text-review')).toHaveCount(0);
  await expect(page.getByTestId('text-curves')).toHaveCount(0);
});

test('New job is always there, asks before clearing typed rows, and keeps the styles', async ({ page }) => {
  await start(page);
  await goTo(page, 'text');
  // Nothing typed: nothing to ask.
  await page.getByTestId('text-new-job').click();
  await expect(page.getByTestId('confirm-dialog')).toHaveCount(0);

  await typeRows(page, JOB);
  await page.getByTestId('presets-toggle').click();
  await page.getByTestId('preset-edit-0').click();
  await page.getByTestId('preset-name-0').fill('ធំបំផុត');

  await page.getByTestId('text-new-job').click();
  await page.getByTestId('confirm-no').click();
  await expect(rows(page)).toHaveCount(3);

  await convert(page);
  await expect(page.getByTestId('text-new-job')).toBeVisible();
  await page.getByTestId('text-new-job').click();
  await page.getByTestId('confirm-yes').click();
  await expect(rows(page)).toHaveCount(1);
  await expect(row(page, 0)).toHaveValue('');
  // The next job starts by typing.
  await expect(row(page, 0)).toBeFocused();
  await expect(page.getByTestId('text-review')).toHaveCount(0);
  await expect(page.getByTestId('text-curves')).toHaveCount(0);
  await expect(page.getByTestId('text-preset-0').locator('option').first()).toHaveText('ធំបំផុត');
});

test('a new document starts empty, while rows stay when the window is only closed', async ({ page }) => {
  await start(page);
  await goTo(page, 'text');
  await row(page, 0).fill('ក្នុងការងារនេះ');
  // Only typed: closing loses nothing, so it does not ask, and the row is still there.
  await page.getByTestId('modal-close').click();
  await expect(page.getByTestId('text-modal')).toHaveCount(0);
  await goTo(page, 'text');
  await expect(row(page, 0)).toHaveValue('ក្នុងការងារនេះ');

  // Converted and not added: closing asks. Cancel stays; Discard clears.
  await convert(page);
  await page.getByTestId('modal-close').click();
  await page.getByTestId('confirm-no').click();
  await expect(page.getByTestId('text-add-all')).toBeVisible();
  await page.getByTestId('modal-close').click();
  await page.getByTestId('confirm-yes').click();
  await expect(page.getByTestId('text-modal')).toHaveCount(0);
  await goTo(page, 'text');
  await expect(row(page, 0)).toHaveValue('');

  // File → New.
  await row(page, 0).fill('ការងារចាស់');
  await page.getByTestId('modal-close').click();
  await page.getByTestId('brand').click();
  await page.getByTestId('start-new').click();
  await expect(page.getByTestId('design-workspace')).toBeVisible();
  await goTo(page, 'text');
  await expect(row(page, 0)).toHaveValue('');
});

test('an edit after converting makes that row stale: it must be converted again before anything is added', async ({ page }) => {
  await start(page);
  await goTo(page, 'text');
  await typeRows(page, JOB);
  await convert(page);

  await page.getByTestId('text-step-1').locator('.step-head').click();
  await row(page, 1).fill('គ្រឿងសង្ហារិមថ្មី');
  // The text box stays open and focused while the flow steps back.
  await expect(row(page, 1)).toBeFocused();
  await expect(page.getByTestId('text-step-3')).toHaveAttribute('data-state', 'waiting');
  await expect(page.getByTestId('text-add-all')).toHaveCount(0);
  await expect(page.getByTestId('text-step-2')).toHaveAttribute('data-state', 'current');

  await convert(page);
  await page.getByTestId('text-add-all').click();
  await goTo(page, 'import');
  await expect(page.getByTestId('design-list').locator('li')).toHaveCount(3);
  await expect(page.getByTestId('design-list')).toContainText('គ្រឿងសង្ហារិមថ្មី');
});

test('styles can be added, edited, reordered and deleted, up to six, and come back after a reload', async ({ page }) => {
  await start(page);
  await goTo(page, 'text');
  const options = page.getByTestId('text-preset-0').locator('option');
  await expect(options).toHaveText(['ចំណងជើង / Heading', 'អក្សររង / Subtitle', 'អក្សរតូច / Small']);

  await page.getByTestId('presets-toggle').click();
  await page.getByTestId('preset-edit-2').click();
  await page.getByTestId('preset-name-2').fill('ស្លាកតូច');
  await page.getByTestId('preset-height-2').fill('45');
  await page.getByTestId('preset-height-2').blur();
  await page.getByTestId('preset-font-2').selectOption('moul-400');
  await page.getByTestId('preset-align-2').selectOption('right');
  await expect(page.getByTestId('preset-explain-2')).toContainText('45');
  // An empty name or reference letter is allowed while typing, but is never kept.
  await page.getByTestId('preset-glyph-2').fill('');
  await page.getByTestId('preset-glyph-2').blur();
  await expect(page.getByTestId('preset-glyph-2')).toHaveValue('ក');
  await page.getByTestId('preset-edit-2').click();

  await page.getByTestId('preset-up-2').click();
  await expect(options.nth(1)).toHaveText('ស្លាកតូច');
  await expect(page.getByTestId('preset-up-0')).toBeDisabled();

  for (let n = 3; n < 6; n++) {
    await page.getByTestId('preset-add').click();
    await expect(page.locator('[data-testid^="preset-edit-"]')).toHaveCount(n + 1);
  }
  await expect(page.getByTestId('preset-add')).toBeDisabled();

  await page.getByTestId('preset-delete-5').click();
  await page.getByTestId('confirm-yes').click();
  await expect(page.locator('[data-testid^="preset-edit-"]')).toHaveCount(5);

  await page.reload();
  await expect(page.getByTestId('app')).toBeVisible();
  await goTo(page, 'text');
  await expect(options).toHaveCount(5);
  await expect(options.nth(1)).toHaveText('ស្លាកតូច');
  await page.getByTestId('presets-toggle').click();
  await page.getByTestId('preset-edit-1').click();
  await expect(page.getByTestId('preset-height-1')).toHaveValue('45');
  await expect(page.getByTestId('preset-font-1')).toHaveValue('moul-400');
  await expect(page.getByTestId('preset-align-1')).toHaveValue('right');
});

test('rows of a deleted style wait for a new one instead of quietly taking another', async ({ page }) => {
  await start(page);
  await goTo(page, 'text');
  await typeRows(page, [['ក', 'small']]);
  await page.getByTestId('presets-toggle').click();
  await page.getByTestId('preset-delete-2').click();
  await page.getByTestId('confirm-yes').click();
  await expect(page.getByTestId('text-preset-0')).toHaveValue('');
  await expect(page.getByTestId('text-convert-all')).toBeDisabled();
  await page.getByTestId('text-preset-0').selectOption('subtitle');
  await expect(page.getByTestId('text-convert-all')).toBeEnabled();
});

test('a style whose font is gone warns, blocks only its rows, and is never drawn in another font', async ({ page }) => {
  await start(page);
  await goTo(page, 'text');
  // A font loaded from a file is used for a style; the style is saved, the font lasts this session.
  await page.getByTestId('presets-toggle').click();
  await page.getByTestId('preset-edit-2').click();
  await page.getByTestId('preset-font-input-2').setInputFiles(fontFile);
  await expect(page.getByTestId('preset-font-2').locator('option:checked')).toHaveText('RiebCNC-Khmer-Regular');
  const id = await page.getByTestId('preset-font-2').inputValue();
  expect(id).toMatch(/^file-/);
  await typeRows(page, [['មានពុម្ព', 'heading'], ['បាត់ពុម្ព', 'small']]);
  await page.getByTestId('text-convert-all').click();
  await expect(page.getByTestId('text-add-all')).toBeEnabled({ timeout: 60_000 });
  await page.getByTestId('modal-close').click();
  await page.getByTestId('confirm-yes').click();

  await page.reload();
  await expect(page.getByTestId('app')).toBeVisible();
  await goTo(page, 'text');
  await typeRows(page, [['មានពុម្ព', 'heading'], ['បាត់ពុម្ព', 'small']]);
  await expect(page.getByTestId('text-preset-1').locator('option:checked')).toContainText('⚠');
  await expect(page.getByTestId('row-font-missing')).toBeVisible();
  await expect(page.getByTestId('text-live-0')).toBeVisible();
  await expect(page.getByTestId('text-live-1')).toHaveCount(0);
  await expect(page.getByTestId('text-stage')).toContainText('Font not found');
  await page.getByTestId('presets-toggle').click();
  await expect(page.getByTestId('preset-missing-2')).toBeVisible();
  await expect(page.getByTestId('preset-2')).toContainText('Font not found');

  // The other row converts; the blocked one stops the batch from being added.
  await page.getByTestId('text-convert-all').click();
  await expect(page.getByTestId('text-review-0').getByTestId('text-stats-0')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('text-review-1')).toHaveAttribute('data-ok', 'false');
  await expect(page.getByTestId('text-add-blocked')).toBeVisible();
  await expect(page.getByTestId('text-add-all')).toBeDisabled();

  // The same file uploaded again after the reload is the same font, with the same id, so the style finds it again.
  await page.getByTestId('text-step-1').locator('.step-head').click();
  // The styles list folds away with step 1, so it is opened again.
  await page.getByTestId('presets-toggle').click();
  await page.getByTestId('preset-edit-0').click();
  await page.getByTestId('preset-font-input-0').setInputFiles(fontFile);
  await expect(page.getByTestId('preset-font-0').locator('option:checked')).toHaveText('RiebCNC-Khmer-Regular');
  expect(await page.getByTestId('preset-font-0').inputValue()).toBe(id);
  await expect(page.getByTestId('preset-missing-2')).toHaveCount(0);
  await expect(page.getByTestId('preset-2')).not.toContainText('Font not found');
  // Listed once, however many times the file is chosen.
  await expect(page.getByTestId('preset-font-0').locator(`option[value="${id}"]`)).toHaveCount(1);
});

for (const lang of ['en', 'km'] as const) {
  test(`the window fits a 360 px phone without sideways scrolling (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto('/');
    if (lang === 'en') await page.getByTestId('lang').click();
    await expect(page.getByTestId('app')).toBeVisible();
    await goTo(page, 'text');
    await typeRows(page, JOB);
    await page.getByTestId('presets-toggle').click();
    await page.getByTestId('preset-edit-0').click();
    const fits = () => page.evaluate(() => {
      const over = [document.documentElement, ...document.querySelectorAll('dialog.modal, dialog.modal *')]
        .filter(el => el.scrollWidth > el.clientWidth + 1 && !['visible', 'hidden', 'clip'].includes(getComputedStyle(el).overflowX) || (el as HTMLElement).getBoundingClientRect().right > innerWidth + 1)
        .filter(el => !el.closest('svg'));
      return over.map(el => `${el.tagName}.${(el as HTMLElement).className}`);
    });
    expect(await fits()).toEqual([]);
    await convert(page);
    expect(await fits()).toEqual([]);
  });
}
