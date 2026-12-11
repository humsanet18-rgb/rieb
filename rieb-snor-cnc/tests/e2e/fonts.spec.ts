import { expect, test, type Page } from '@playwright/test';
import { goTo } from './nav';

async function openTextTool(page: Page) {
  await page.goto('/');
  await expect(page.getByTestId('app')).toBeVisible();
  await page.getByTestId('lang').click();
  await page.getByTestId('start-new').click();
  await expect(page.getByTestId('text-tool-panel')).toBeVisible();
}

const familyOf = (page: Page, testId: string) => page.getByTestId(testId).evaluate(el => getComputedStyle(el).fontFamily);

test('the text box shows the chosen font, and bundled fonts give exact outlines', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(String(e)));
  await openTextTool(page);
  await page.getByTestId('tt-text').fill('សួស្តី');
  await expect.poll(() => familyOf(page, 'tt-text')).toContain('Rieb CNC Khmer');

  // A bundled font loads when chosen; the box and the reference letter switch to it.
  await page.getByTestId('tt-font').selectOption('kh-khmerossiemreap');
  await expect.poll(() => familyOf(page, 'tt-text')).toContain('RC kh-khmerossiemreap');
  await expect.poll(() => familyOf(page, 'tt-glyph')).toContain('RC kh-khmerossiemreap');
  expect(await page.evaluate(() => document.fonts.check('16px "RC kh-khmerossiemreap"', 'ក'))).toBe(true);
  await expect(page.getByTestId('tt-method')).toHaveClass(/ok/);
  await expect(page.getByTestId('text-preview')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
  const siemreap = await page.getByTestId('tt-size').innerText();

  // Another font gives other outlines.
  await page.getByTestId('tt-font').selectOption('moul-400');
  await expect.poll(() => familyOf(page, 'tt-text')).toContain('RC moul-400');
  await expect(page.getByTestId('text-preview')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
  await expect(page.getByTestId('tt-size')).not.toHaveText(siemreap);
  await page.getByTestId('tt-convert').click();
  await expect(page.getByTestId('toast')).toContainText(/Text converted/);
  expect(errors).toEqual([]);
});

test('fonts on this computer are read through the browser, with exact outlines', async ({ page }) => {
  // Stands in for Chrome's Local Font Access: one "installed" font, whose file is a bundled one.
  await page.addInitScript(() => {
    (window as unknown as { queryLocalFonts: () => Promise<unknown[]> }).queryLocalFonts = async () => [{
      family: 'Khmer OS Content', fullName: 'Workshop Khmer Test', postscriptName: 'WorkshopKhmerTest', style: 'Regular',
      blob: async () => (await fetch('/fonts/khmer/khmerossiemreap.ttf')).blob()
    }, {
      family: 'Courier New', fullName: 'Courier New', postscriptName: 'CourierNewPSMT', style: 'Regular', blob: async () => new Blob()
    }];
  });
  await openTextTool(page);
  await page.getByTestId('tt-font-local').click();
  await expect(page.getByTestId('tt-font-local')).toHaveCount(0);
  // Khmer fonts and English fonts are both listed, the Khmer ones first.
  await expect(page.getByTestId('tt-font').locator('option[value="local-WorkshopKhmerTest"]')).toHaveCount(1);
  await expect(page.getByTestId('tt-font').locator('option[value="local-CourierNewPSMT"]')).toHaveCount(1);
  await page.getByTestId('tt-font').selectOption('local-WorkshopKhmerTest');
  await expect(page.getByTestId('tt-method')).toHaveClass(/ok/);
  await page.getByTestId('tt-text').fill('ក');
  await expect.poll(() => familyOf(page, 'tt-text')).toContain('RC local WorkshopKhmerTest');
  await expect(page.getByTestId('text-preview')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
  await page.getByTestId('tt-convert').click();
  await expect(page.getByTestId('toast')).toContainText(/Text converted/);
});

test('English text is cut in a bundled English font, measured on H', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(String(e)));
  await openTextTool(page);
  await page.getByTestId('tt-glyph').fill('ក');
  await page.getByTestId('tt-font').selectOption('en-montserrat-bold');
  // An English font has no ក: the reference letter becomes H, and goes back to ក with a Khmer font.
  await expect(page.getByTestId('tt-glyph')).toHaveValue('H');
  await page.getByTestId('tt-font').selectOption('moul-400');
  await expect(page.getByTestId('tt-glyph')).toHaveValue('ក');
  await page.getByTestId('tt-font').selectOption('en-montserrat-bold');
  await expect(page.getByTestId('tt-glyph')).toHaveValue('H');
  await page.getByTestId('tt-text').fill('OPEN 24h');
  await expect(page.getByTestId('text-preview')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
  await expect(page.getByTestId('tt-method')).toHaveClass(/ok/);
  await page.getByTestId('tt-convert').click();
  await expect(page.getByTestId('toast')).toContainText(/Text converted/);
  expect(errors).toEqual([]);
});

test('Font Studio: search, category, preview in the font, details, favourite, recent', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(String(e)));
  await openTextTool(page);
  await page.getByTestId('tt-text').fill('សួស្តី');
  await page.getByTestId('tt-font-browse').click();
  await expect(page.getByTestId('font-studio')).toBeVisible();
  // The current font is shown with its details and a full Khmer check.
  await expect(page.getByTestId('fs-details')).toContainText('Rieb CNC Khmer');
  await expect(page.getByTestId('fs-khmer')).toContainText(/All \d+ checked letters/, { timeout: 20_000 });
  // Search narrows the list; each row shows the typed text in its own font.
  await page.getByTestId('fs-search').fill('siemreap');
  const row = page.getByTestId('fs-font-kh-khmerossiemreap');
  await expect(row).toBeVisible();
  expect(await page.getByTestId('fs-list').locator('li[role="option"]').count()).toBeLessThan(10);
  await expect.poll(() => row.locator('.fs-sample').evaluate(el => getComputedStyle(el).fontFamily)).toContain('RC kh-khmerossiemreap');
  await expect(row.locator('.fs-sample')).toHaveText('សួស្តី');
  await row.click();
  await expect(page.getByTestId('fs-licence')).toHaveText('LGPL-2.1-or-later');
  await page.getByTestId('fs-fav').click();
  await page.getByTestId('fs-use').click();
  await expect(page.getByTestId('font-studio')).toHaveCount(0);
  await expect(page.getByTestId('tt-font')).toHaveValue('kh-khmerossiemreap');
  // Categories, favourites and recent fonts.
  await page.getByTestId('tt-font-browse').click();
  await page.getByTestId('fs-filter-favourites').click();
  await expect(page.getByTestId('fs-list').locator('li[role="option"]')).toHaveCount(1);
  await page.getByTestId('fs-filter-recent').click();
  await expect(page.getByTestId('fs-font-kh-khmerossiemreap')).toBeVisible();
  await page.getByTestId('fs-filter-title').click();
  await expect(page.getByTestId('fs-font-moul-400')).toBeVisible();
  await expect(page.getByTestId('fs-font-kh-khmerossiemreap')).toHaveCount(0);
  // Keyboard: arrows move, Enter uses the font.
  await page.getByTestId('fs-search').fill('koulen');
  await page.getByTestId('fs-search').press('ArrowDown');
  await page.getByTestId('fs-search').press('Enter');
  await expect(page.getByTestId('tt-font')).toHaveValue(/koulen/);
  expect(errors).toEqual([]);
});

test('lengths can be typed and read in cm; they are kept in mm', async ({ page }) => {
  await openTextTool(page);
  await page.getByTestId('tt-text').fill('ក');
  // The unit is on the status bar, as in CorelDRAW; every length field follows it.
  await page.getByTestId('sb-unit').selectOption('cm');
  await expect(page.getByTestId('tt-height')).toHaveValue('12');
  await page.getByTestId('tt-height').fill('15');
  await page.getByTestId('tt-height').blur();
  await expect(page.getByTestId('text-preview')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
  await expect(page.getByTestId('tt-ref')).toHaveText('15.000 cm');
  // Back to mm: the same height, in mm.
  await page.getByTestId('sb-unit').selectOption('mm');
  await expect(page.getByTestId('tt-height')).toHaveValue('150');
  // The choice is remembered.
  await page.getByTestId('sb-unit').selectOption('cm');
  await page.reload();
  await expect(page.getByTestId('app')).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('rieb-snor.prefs') || '{}').unit)).toBe('cm');
});

test('Start shows the document in small and the fonts used last, which start the Text tool', async ({ page }) => {
  await openTextTool(page);
  await page.getByTestId('tt-font').selectOption('battambang-400');
  await page.getByTestId('tt-font').selectOption('moul-400');
  await page.getByTestId('tt-text').fill('ក');
  await expect(page.getByTestId('text-preview')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
  await page.getByTestId('tt-convert').click();
  await expect(page.getByTestId('toast')).toContainText(/Text converted/);
  await goTo(page, 'home');
  await expect(page.getByTestId('home')).toBeVisible();
  await expect(page.getByTestId('home-continue').getByTestId('project-thumb').locator('path').first()).toHaveAttribute('d', /^M/);
  const fonts = page.getByTestId('start-fonts');
  await expect(fonts.locator('button').first()).toHaveAttribute('data-testid', 'start-font-moul-400');
  // A recent font starts a new document with the Text tool in that font.
  await page.getByTestId('start-font-battambang-400').click();
  await expect(page.getByTestId('text-tool-panel')).toBeVisible();
  await expect(page.getByTestId('tt-font')).toHaveValue('battambang-400');
});
