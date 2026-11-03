import { expect, test, type Page } from '@playwright/test';

async function openTextTool(page: Page) {
  await page.goto('/');
  await expect(page.getByTestId('app')).toBeVisible();
  await page.getByTestId('lang').click();
  await page.getByTestId('home-text').click();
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
  // Only fonts with Khmer letters are listed.
  await expect(page.getByTestId('tt-font').locator('option[value="local-WorkshopKhmerTest"]')).toHaveCount(1);
  await expect(page.getByTestId('tt-font').locator('option[value="local-CourierNewPSMT"]')).toHaveCount(0);
  await page.getByTestId('tt-font').selectOption('local-WorkshopKhmerTest');
  await expect(page.getByTestId('tt-method')).toHaveClass(/ok/);
  await page.getByTestId('tt-text').fill('ក');
  await expect.poll(() => familyOf(page, 'tt-text')).toContain('RC local WorkshopKhmerTest');
  await expect(page.getByTestId('text-preview')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
  await page.getByTestId('tt-convert').click();
  await expect(page.getByTestId('toast')).toContainText(/Text converted/);
});
