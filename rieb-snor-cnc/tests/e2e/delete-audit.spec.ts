import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { menuCommand } from './nav';

/**
 * Deleting saved projects through the real app and its real browser storage: to the Trash and back, permanently, and
 * what survives a reload. Then the System audit: a real run, its findings, the exported reports and the history.
 */

function watchCrashes(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(String(e)));
  return errors;
}

async function rename(page: Page, name: string) {
  const field = page.getByTestId('project-name');
  await field.fill(name);
  await field.press('Enter');
  await expect(field).toHaveValue(name);
  await expect(page.getByTestId('save-state')).toHaveAttribute('data-state', 'saved');
}

/** Saves one document per name; the last one stays open. */
async function makeDocs(page: Page, names: string[]) {
  await page.goto('/');
  await page.getByTestId('lang').click();
  await page.getByTestId('start-new').click();
  for (const [i, name] of names.entries()) {
    if (i) {
      await menuCommand(page, 'file', 'file.new');
      await expect(page.getByTestId('save-state')).toHaveAttribute('data-state', 'new');
    }
    await rename(page, name);
  }
}

const projectRow = (page: Page, name: string) => page.getByTestId('project-list').locator('li').filter({ hasText: name });
const trashRow = (page: Page, name: string) => page.getByTestId('trash-list').locator('li').filter({ hasText: name });
const projectNames = (page: Page) => page.getByTestId('project-list').locator('.project-open b');
const trashTab = (page: Page) => page.getByTestId('tab-trash');

async function openProjects(page: Page) {
  await menuCommand(page, 'file', 'file.open');
  await expect(page.getByTestId('projects')).toBeVisible();
  await expect(page.getByTestId('project-list').locator('li').first()).toBeVisible();
}

async function confirm(page: Page, yes: boolean) {
  const sheet = page.getByTestId('confirm-dialog');
  await expect(sheet).toBeVisible();
  const text = await sheet.innerText();
  await page.getByTestId(yes ? 'confirm-yes' : 'confirm-no').click();
  await expect(sheet).toBeHidden();
  return text;
}

test('delete to Trash, restore, delete permanently and empty the Trash, all kept after reload', async ({ page }) => {
  const crashes = watchCrashes(page);
  await makeDocs(page, ['Alpha', 'Bravo', 'Charlie', 'Delta']);
  await openProjects(page);
  await expect(projectNames(page)).toHaveCount(4);

  // The open document cannot be deleted or selected.
  await expect(projectRow(page, 'Delta').locator('[data-testid^="delete-"]')).toBeDisabled();
  await expect(projectRow(page, 'Delta').locator('[data-testid^="pick-"]')).toBeDisabled();

  // The red Delete button asks first, naming the project; Cancel keeps it.
  const del = projectRow(page, 'Bravo').locator('[data-testid^="delete-"]');
  const [r, g, b] = (await del.evaluate(e => getComputedStyle(e).color)).match(/\d+/g)!.map(Number);
  expect(r - Math.max(g, b), 'the Delete button is red').toBeGreaterThan(80);
  await del.click();
  expect(await confirm(page, false)).toMatch(/Move to Trash\?[\s\S]*“Bravo”[\s\S]*saved work/);
  await expect(projectRow(page, 'Bravo')).toHaveCount(1);
  await expect(trashTab(page)).toContainText('Trash (0)');

  await del.click();
  await confirm(page, true);
  await expect(projectRow(page, 'Bravo')).toHaveCount(0);
  await expect(trashTab(page)).toContainText('Trash (1)');

  // A reload keeps the Trash: Bravo is not in the list, it is in the Trash.
  await page.reload();
  await openProjects(page);
  await expect(projectNames(page)).toHaveText(['Delta', 'Charlie', 'Alpha']);
  await trashTab(page).click();
  await expect(trashRow(page, 'Bravo')).toHaveCount(1);
  await expect(page.getByTestId('trash-hint')).toBeVisible();

  // Restore needs no question; the project comes back whole and stays back after a reload.
  await trashRow(page, 'Bravo').locator('[data-testid^="restore-"]').click();
  await expect(page.getByTestId('trash-empty')).toBeVisible();
  await page.reload();
  await openProjects(page);
  await expect(projectNames(page)).toHaveCount(4);
  await projectRow(page, 'Bravo').locator('.project-open').click();
  await expect(page.getByTestId('project-name')).toHaveValue('Bravo');

  // The row's context menu deletes too (right click), and a menu opened with the ⋯ button works by keyboard.
  await openProjects(page);
  await projectRow(page, 'Charlie').locator('.project-open').click({ button: 'right' });
  await expect(page.getByTestId('row-menu')).toBeVisible();
  await page.getByTestId('row-menu-delete').click();
  expect(await confirm(page, true)).toContain('“Charlie”');
  await expect(projectRow(page, 'Charlie')).toHaveCount(0);
  await projectRow(page, 'Alpha').locator('[data-testid^="more-"]').click();
  await expect(page.getByTestId('row-menu')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('row-menu')).toBeHidden();
  await expect(page.getByTestId('projects')).toBeVisible();

  // Select all picks everything except the open document (now Bravo); Delete selected names them all.
  await page.getByTestId('select-all').check();
  await expect(page.getByTestId('selected-count')).toHaveText('2 selected');
  await page.getByTestId('delete-selected').click();
  expect(await confirm(page, true)).toMatch(/Move 2 projects to Trash\?[\s\S]*“(Delta|Alpha)”, “(Delta|Alpha)”/);
  await expect(projectNames(page)).toHaveText(['Bravo']);
  await expect(trashTab(page)).toContainText('Trash (3)');

  // Permanent delete asks again and says it cannot be undone.
  await trashTab(page).click();
  await trashRow(page, 'Charlie').locator('[data-testid^="purge-"]').click();
  expect(await confirm(page, true)).toMatch(/Delete permanently\?[\s\S]*“Charlie”[\s\S]*cannot be undone/);
  await expect(trashRow(page, 'Charlie')).toHaveCount(0);
  await expect(trashTab(page)).toContainText('Trash (2)');

  // Empty Trash asks with the count; Cancel keeps both.
  await page.getByTestId('empty-trash').click();
  expect(await confirm(page, false)).toContain('All 2 projects');
  await expect(trashTab(page)).toContainText('Trash (2)');
  await page.getByTestId('empty-trash').click();
  await confirm(page, true);
  await expect(page.getByTestId('trash-empty')).toBeVisible();

  // After a reload only the open document is left, and the Trash is empty.
  await page.reload();
  await openProjects(page);
  await expect(projectNames(page)).toHaveText(['Bravo']);
  await trashTab(page).click();
  await expect(page.getByTestId('trash-empty')).toBeVisible();
  expect(crashes).toEqual([]);
});

test('the Start screen deletes a recent project after asking, and the Trash brings it back', async ({ page }) => {
  await makeDocs(page, ['Old job', 'Current job']);
  await page.getByTestId('brand').click();
  await expect(page.getByTestId('home')).toBeVisible();
  const docs = page.getByTestId('start-docs');
  await expect(docs.locator('li')).toHaveCount(1);
  await docs.locator('[data-testid^="start-delete-"]').click();
  expect(await confirm(page, true)).toContain('“Old job”');
  await expect(page.getByTestId('start-docs')).toHaveCount(0);
  await page.reload();
  await page.getByTestId('brand').click();
  await expect(page.getByTestId('start-docs')).toHaveCount(0);

  await page.getByTestId('start-open').click();
  await expect(page.getByTestId('projects')).toBeVisible();
  await page.getByTestId('tab-trash').click();
  await trashRow(page, 'Old job').locator('[data-testid^="restore-"]').click();
  await expect(page.getByTestId('trash-empty')).toBeVisible();
  await page.getByTestId('tab-projects').click();
  await expect(projectNames(page)).toHaveCount(2);
});

async function waitForAudit(page: Page) {
  await expect(page.getByTestId('audit-progress')).toBeHidden({ timeout: 150_000 });
  await expect(page.getByTestId('audit-run-full')).toBeEnabled();
}
const finding = (page: Page, id: string) => page.getByTestId(`audit-${id}`);
/** Checks one finding's status; on a mismatch the message carries what the check found and its evidence. */
async function expectStatus(page: Page, id: string, status: string) {
  const el = finding(page, id);
  await expect(el).toHaveCount(1);
  const got = await el.getAttribute('data-status');
  const why = got === status ? '' : await el.evaluate(e => `${e.querySelector('[data-testid="audit-summary"]')?.textContent}\n${e.querySelector('[data-testid="audit-evidence"]')?.textContent ?? ''}`);
  expect(got, `${id}: ${why}`).toBe(status);
}

test('the System audit runs real checks, exports genuine reports and keeps its history', async ({ page }) => {
  test.setTimeout(240_000);
  const crashes = watchCrashes(page);
  await page.goto('/');
  await page.getByTestId('lang').click();
  await page.getByTestId('top-audit').click();
  await expect(page.getByTestId('audit-modal')).toBeVisible();
  await expect(page.getByTestId('audit-never')).toBeVisible();

  await page.getByTestId('audit-run-full').click();
  await waitForAudit(page);

  // Known, genuine results: these are what the checks find in this build, not what we wish they found.
  await expectStatus(page, 'export.svg', 'pass');
  await expectStatus(page, 'export.tap', 'pass');
  await expectStatus(page, 'data.selftest', 'pass');
  await expectStatus(page, 'health.worker', 'pass');
  await expectStatus(page, 'khmer.shaping', 'pass');
  await expectStatus(page, 'export.mach3-modes', 'fail');
  await expectStatus(page, 'khmer.invalid', 'fail');
  // Machine behaviour is never claimed by the app.
  await expectStatus(page, 'export.machine-run', 'manual');
  await expect(page.getByTestId('audit-critical').locator('b')).not.toHaveText('0');
  const score = (await page.getByTestId('audit-score').locator('b').innerText()).match(/^(\d{1,3})\/100$/)?.[1];
  expect(score).toBeDefined();

  // Every finding can run on its own (a passed one starts folded).
  await finding(page, 'export.svg').locator('summary').click();
  await page.getByTestId('audit-run-export.svg').click();
  await waitForAudit(page);
  await expectStatus(page, 'export.svg', 'pass');

  // The JSON report holds the same findings the window shows.
  const [json] = await Promise.all([page.waitForEvent('download'), page.getByTestId('audit-export-json').click()]);
  expect(json.suggestedFilename()).toMatch(/^audit-\d{4}-\d{2}-\d{2}-\d{4}\.json$/);
  const report = JSON.parse(await readFile(await json.path(), 'utf8'));
  expect(report.format).toBe('rieb-snor-audit');
  expect(report.environment.build).toMatch(/^\d/);
  const byId = Object.fromEntries(report.results.map((r: { id: string; status: string }) => [r.id, r.status]));
  expect(byId['export.mach3-modes']).toBe('fail');
  expect(byId['data.selftest']).toBe('pass');
  expect(byId['export.machine-run']).toBe('manual');
  expect(report.results.length).toBeGreaterThan(40);
  expect(String(report.score.health)).toBe(score);

  const [html] = await Promise.all([page.waitForEvent('download'), page.getByTestId('audit-export-html').click()]);
  const page2 = await readFile(await html.path(), 'utf8');
  expect(page2).toMatch(/^<!doctype html>/i);
  expect(page2).toContain('export.mach3-modes');
  expect(page2).not.toMatch(/<script/i);

  // Re-run failed checks only, then the history lists every run, newest first, and survives a reload.
  await page.getByTestId('audit-rerun-failed').click();
  await waitForAudit(page);
  await expectStatus(page, 'export.mach3-modes', 'fail');
  await page.getByTestId('audit-history-toggle').click();
  await expect(page.getByTestId('audit-history').locator('li')).toHaveCount(3);
  await page.reload();
  await page.getByTestId('top-audit').click();
  await expect(page.getByTestId('audit-score')).toBeVisible();
  await page.getByTestId('audit-history-toggle').click();
  await expect(page.getByTestId('audit-history').locator('li')).toHaveCount(3);
  expect(crashes).toEqual([]);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('the Open window and the audit fit the screen and work', async ({ page }) => {
    await makeDocs(page, ['Phone A', 'Phone B']);
    const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

    await openProjects(page);
    expect(await fits()).toBe(true);
    const del = projectRow(page, 'Phone A').locator('[data-testid^="delete-"]');
    await expect(del).toBeVisible();
    const box = await del.boundingBox();
    expect(box && box.width >= 24 && box.height >= 24).toBe(true);
    await del.click();
    expect(await confirm(page, true)).toContain('“Phone A”');
    await expect(trashTab(page)).toContainText('Trash (1)');
    await page.getByTestId('modal-close').first().click();

    // On a phone the Audit button leaves the work screen's top bar; Help in the ☰ menu still opens it.
    await expect(page.getByTestId('top-audit')).toBeHidden();
    await menuCommand(page, 'help', 'help.audit');
    await expect(page.getByTestId('audit-modal')).toBeVisible();
    await page.getByTestId('audit-category').selectOption('ui');
    await page.getByTestId('audit-run-category').click();
    await waitForAudit(page);
    await expect(page.getByTestId('audit-group-ui')).toBeVisible();
    await expectStatus(page, 'ui.overflow', 'pass');
    expect(await fits()).toBe(true);
  });
});
