import { expect, test, type Page } from '@playwright/test';
import { view } from './nav';

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(String(e)));
  return errors;
}

const items = (page: Page) => page.getByTestId('design-canvas').locator('path.v-item');
const TEXTS = ['ហាងលក់', 'គ្រឿងសង្ហារិម', 'ភ្នំពេញ'];

test('Text tool: three kinds of text in rows → one Convert → three text curves, and one Undo takes them back', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await expect(page.getByTestId('app')).toBeVisible();
  await page.getByTestId('lang').click();
  await page.getByTestId('start-new').click();
  await expect(page.getByTestId('text-tool-panel')).toBeVisible();

  // Several kinds: a row for each style, ready to type in.
  await page.getByTestId('tt-mode-many').check();
  await expect(page.locator('[data-testid^="tt-input-"]')).toHaveCount(3);
  await expect(page.getByTestId('tt-preset-0')).toHaveValue('heading');
  await expect(page.getByTestId('tt-preset-1')).toHaveValue('subtitle');
  await expect(page.getByTestId('tt-preset-2')).toHaveValue('small');
  await expect(page.getByTestId('tt-rows-convert')).toBeDisabled();

  for (const [i, text] of TEXTS.entries()) await page.getByTestId(`tt-input-${i}`).fill(text);
  // Each row is live on the page in its own font and size, the heading the largest.
  const heights: number[] = [];
  for (let i = 0; i < 3; i++) {
    await expect(page.getByTestId(`text-row-preview-${i}-path`)).toBeVisible({ timeout: 30_000 });
    heights.push(parseFloat(await page.getByTestId(`text-row-preview-${i}-h`).textContent() ?? ''));
  }
  expect(heights[0]).toBeGreaterThan(heights[1]);
  expect(heights[1]).toBeGreaterThan(heights[2]);

  // A row's own font and size change that row only; its style stays as saved.
  await page.getByTestId('tt-row-height-0').fill('100');
  await page.getByTestId('tt-row-height-0').press('Enter');
  await expect.poll(async () => parseFloat(await page.getByTestId('text-row-preview-0-h').textContent() ?? '')).toBeLessThan(heights[0] * 0.6);
  await page.getByTestId('tt-row-font-0').selectOption('battambang-700');
  await expect(page.getByTestId('tt-preset-0')).toHaveValue('heading');
  await expect(page.getByTestId('tt-row-reset-0')).toBeVisible();
  await expect(page.getByTestId('tt-row-reset-1')).toHaveCount(0);
  await expect(page.getByTestId('tt-row-height-1')).toHaveValue('120');

  await page.getByTestId('tt-rows-convert').click();
  await expect(items(page)).toHaveCount(3, { timeout: 60_000 });
  await page.getByTestId('undo').click();
  await expect(items(page)).toHaveCount(0);

  // The choice of rows is remembered; the text never is.
  await page.reload();
  await view(page, 'design');
  await page.getByTestId('tool-text').click();
  await expect(page.getByTestId('tt-mode-many')).toBeChecked();
  await expect(page.locator('[data-testid^="tt-input-"]')).toHaveCount(3);
  for (let i = 0; i < 3; i++) await expect(page.getByTestId(`tt-input-${i}`)).toHaveValue('');

  // One kind works as before.
  await page.getByTestId('tt-mode-one').check();
  await expect(page.getByTestId('tt-text')).toBeVisible();
  expect(errors).toEqual([]);
});

test('Text tool rows: English text in the default Khmer styles, whose fonts have no English letters', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await expect(page.getByTestId('app')).toBeVisible();
  await page.getByTestId('lang').click();
  await page.getByTestId('start-new').click();
  await page.getByTestId('tt-mode-many').check();
  // Moul and Battambang Bold have no English letters: those come from a matching English font.
  await page.getByTestId('tt-input-0').fill('ប្រឡង Exam');
  await page.getByTestId('tt-input-1').fill('Examination 2026');
  for (const i of [0, 1]) await expect(page.getByTestId(`text-row-preview-${i}-path`)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('row-english')).toHaveCount(1);
  await expect(page.getByTestId('text-error')).toHaveCount(0);
  await page.getByTestId('tt-rows-convert').click();
  await expect(items(page)).toHaveCount(2, { timeout: 60_000 });
  expect(errors).toEqual([]);
});
