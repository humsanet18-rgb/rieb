import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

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

test('buttons and labels use Khmer OS Content for Khmer text', async ({ page }) => {
  await page.goto('/');
  // The page has no buttons until the app has drawn.
  await expect(page.getByTestId('app')).toBeVisible();
  const r = await page.evaluate(async () => {
    await document.fonts.load('16px "Khmer OS Content"', 'កខគ');
    return {
      ok: document.fonts.check('16px "Khmer OS Content"', 'ក'),
      family: getComputedStyle(document.querySelector('button')!).fontFamily
    };
  });
  expect(r.ok).toBe(true);
  expect(r.family).toMatch(/^"?Khmer OS Content"?/);
});

test('quick job: Khmer text → foam → TAP file in three steps', async ({ page }) => {
  const errors = watchErrors(page);
  await start(page);
  await page.getByTestId('home-quick').click();
  await expect(page.getByTestId('quick')).toHaveAttribute('data-step', 'text');
  // Nothing typed and nothing imported: there is nothing to go on with.
  await expect(page.getByTestId('q-next')).toBeDisabled();

  await page.getByTestId('q-text').fill('សួស្តី');
  await page.getByTestId('q-height').fill('100');
  await page.getByTestId('q-height').blur();
  await expect(page.getByTestId('q-preview')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('q-size')).toContainText('mm');

  await page.getByTestId('q-next').click();
  await expect(page.getByTestId('quick')).toHaveAttribute('data-step', 'nest');
  await expect(page.getByTestId('q-sheet')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('q-stats')).toContainText('1 sheets');
  await expect(page.getByTestId('q-qty-0')).toHaveText('1');

  // Two copies: the layout is out of date until it is nested again.
  await page.getByTestId('q-more-0').click();
  await expect(page.getByTestId('q-stale')).toBeVisible();
  await expect(page.getByTestId('q-next')).toBeDisabled();
  await page.getByTestId('q-nest').click();
  await expect(page.getByTestId('q-next')).toBeEnabled({ timeout: 60_000 });

  await page.getByTestId('q-next').click();
  await expect(page.getByTestId('quick')).toHaveAttribute('data-step', 'export');
  await expect(page.getByTestId('q-review')).toBeVisible({ timeout: 60_000 });
  // The machine file needs the operator's confirmation.
  await expect(page.getByTestId('q-download-tap')).toBeDisabled();
  await page.getByTestId('q-confirm').check();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId('q-download-tap').click()]);
  expect(file.suggestedFilename()).toMatch(/\.tap$/);
  const tap = await readFile((await file.path())!, 'utf8');
  expect(tap).toMatch(/G1 X/);

  // Going back and changing the text replaces the curves instead of adding a second copy.
  await page.getByTestId('quick-step-text').click();
  await page.getByTestId('q-text').fill('ក');
  await page.getByTestId('q-next').click();
  await expect(page.getByTestId('q-design-list').locator('li')).toHaveCount(1);
  await page.getByTestId('q-advanced').click();
  await expect(page.getByTestId('design-workspace')).toBeVisible();
  await expect(page.getByTestId('design-canvas').locator('path.v-item')).toHaveCount(1);
  expect(errors).toEqual([]);
});

for (const [width, height] of [[1920, 1080], [1366, 768], [1024, 768], [768, 1024], [390, 844], [360, 800]] as const) {
  test(`quick job fits at ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await page.getByTestId('home-quick').click();
    await page.getByTestId('q-text').fill('រៀបអក្សរ CNC');
    await expect(page.getByTestId('q-preview')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('q-next')).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
}
