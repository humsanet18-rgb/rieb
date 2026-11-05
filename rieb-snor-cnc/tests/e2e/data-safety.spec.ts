import { expect, test, type Page } from '@playwright/test';
import { menuCommand, showPanel, view } from './nav';

/**
 * Documents never mix: two documents with different Khmer text, New, Open, Save, Save As, undo, reload, and a second
 * tab editing the same document.
 */

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(String(e)));
  return errors;
}

const items = (page: Page) => page.getByTestId('design-canvas').locator('path.v-item');

/** Types Khmer text with the Text tool and converts it to curves: one object named after the text. */
async function typeKhmer(page: Page, text: string) {
  await showPanel(page);
  await page.getByTestId('tt-text').fill(text);
  await expect(page.getByTestId('text-preview')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
  await page.getByTestId('tt-convert').click();
  await expect(items(page)).toHaveCount(1);
}

async function rename(page: Page, name: string) {
  const field = page.getByTestId('project-name');
  await field.fill(name);
  await field.press('Enter');
  await expect(field).toHaveValue(name);
}

const saved = (page: Page) => expect(page.getByTestId('save-state')).toHaveAttribute('data-state', 'saved');

/** The names of the objects on the page, read from the selection after Select all. */
async function expectLetters(page: Page, text: string | null) {
  await view(page, 'design');
  if (text === null) { await expect(items(page)).toHaveCount(0); return; }
  await expect(items(page)).toHaveCount(1);
  await page.getByTestId('tool-pick').click();
  await page.getByTestId('design-canvas').focus();
  await page.keyboard.press('Control+a');
  await expect(page.getByTestId('pb-selection')).toContainText(text);
  await page.keyboard.press('Escape');
}

async function openDoc(page: Page, name: string) {
  await menuCommand(page, 'file', 'file.open');
  await expect(page.getByTestId('projects')).toBeVisible();
  await page.getByTestId('project-list').locator('.project-open', { has: page.getByText(name, { exact: true }) }).click();
  await expect(page.getByTestId('projects')).toBeHidden();
  await expect(page.getByTestId('project-name')).toHaveValue(name);
}

test('two Khmer documents never mix: New, Open, Save As, undo and reload', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await page.getByTestId('lang').click();
  await page.getByTestId('start-new').click();
  await typeKhmer(page, 'សួស្តី');
  await rename(page, 'Doc A');
  await saved(page);

  // New: an empty document of its own, with no history.
  await menuCommand(page, 'file', 'file.new');
  await expect(page.getByTestId('project-name')).not.toHaveValue('Doc A');
  await expect(page.getByTestId('save-state')).toHaveAttribute('data-state', 'new');
  await expect(page.getByTestId('undo')).toBeDisabled();
  await expectLetters(page, null);

  await page.getByTestId('tool-text').click();
  await typeKhmer(page, 'ជំរាបសួរ');
  await rename(page, 'Doc B');
  await saved(page);

  // Undo all the way back stays inside Doc B; redo brings it all back.
  while (await page.getByTestId('undo').isEnabled()) await page.getByTestId('undo').click();
  await expect(page.getByTestId('project-name')).not.toHaveValue('Doc A');
  await expect(items(page)).toHaveCount(0);
  while (await page.getByTestId('redo').isEnabled()) await page.getByTestId('redo').click();
  await expect(page.getByTestId('project-name')).toHaveValue('Doc B');
  await expectLetters(page, 'ជំរាបសួរ');
  await saved(page);

  // Open loads only the chosen document, with fresh history.
  await openDoc(page, 'Doc A');
  await expectLetters(page, 'សួស្តី');
  await expect(page.getByTestId('undo')).toBeDisabled();

  // Save As: an independent copy; changing it leaves Doc A alone.
  await page.keyboard.press('Control+Shift+S');
  await page.getByTestId('confirm-input').fill('Doc A copy');
  await page.getByTestId('confirm-yes').click();
  await expect(page.getByTestId('project-name')).toHaveValue('Doc A copy');
  await page.getByTestId('design-canvas').focus();
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Delete');
  await expect(items(page)).toHaveCount(0);
  await saved(page);
  await openDoc(page, 'Doc A');
  await expectLetters(page, 'សួស្តី');

  // A reload brings back the open document as it was.
  await page.reload();
  await view(page, 'design');
  await expect(page.getByTestId('project-name')).toHaveValue('Doc A');
  await expectLetters(page, 'សួស្តី');

  // Each document still has its own letters.
  await openDoc(page, 'Doc B');
  await expectLetters(page, 'ជំរាបសួរ');
  await openDoc(page, 'Doc A copy');
  await expectLetters(page, null);
  expect(errors).toEqual([]);
});

test('Save writes a new document at once; Start lists only what was saved', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('lang').click();
  await page.getByTestId('start-new').click();
  await rename(page, 'Kept empty');
  await page.keyboard.press('Control+s');
  await saved(page);
  await page.getByTestId('brand').click();
  await expect(page.getByTestId('home-continue')).toContainText('Kept empty');
  await page.reload();
  await menuCommand(page, 'file', 'file.open');
  await expect(page.getByTestId('project-list')).toContainText('Kept empty');
});

test('a second tab cannot overwrite the document; the conflict keeps both versions', async ({ page, context }) => {
  await page.goto('/');
  await page.getByTestId('lang').click();
  await page.getByTestId('start-new').click();
  await typeKhmer(page, 'ក');
  await rename(page, 'Shared');
  await saved(page);

  const other = await context.newPage();
  await other.goto('/');
  await openDoc(other, 'Shared');
  await expectLetters(other, 'ក');
  await rename(other, 'Shared by tab 2');
  await expect(other.getByTestId('save-state')).toHaveAttribute('data-state', 'saved');

  // This tab's next save finds a newer copy and refuses to write over it.
  await rename(page, 'Shared by tab 1');
  await expect(page.getByTestId('conflict-bar')).toBeVisible();
  await expect(page.getByTestId('save-state')).toHaveAttribute('data-state', 'conflict');
  await page.getByTestId('conflict-copy').click();
  await expect(page.getByTestId('conflict-bar')).toBeHidden();
  await saved(page);
  await expect(page.getByTestId('project-name')).toHaveValue(/Shared by tab 1/);

  // Both versions are there.
  await menuCommand(page, 'file', 'file.open');
  const list = page.getByTestId('project-list');
  await expect(list).toContainText('Shared by tab 2');
  await expect(list).toContainText('Shared by tab 1');
  await other.close();
});
