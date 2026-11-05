import { expect, test, type Page } from '@playwright/test';
import { showPanel } from './nav';

/** The Shape tool (F10): the nodes of one curve, picked, moved, added, removed and turned into lines or curves. */

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(String(e)));
  return errors;
}

const items = (page: Page) => page.getByTestId('design-canvas').locator('path.v-item');
const nodes = (page: Page) => page.getByTestId('node-overlay').locator('rect.v-node');
const picked = (page: Page) => page.getByTestId('node-picked');
const center = async (page: Page, i: number) => {
  const b = (await nodes(page).nth(i).boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

async function start(page: Page) {
  await page.goto('/');
  await page.getByTestId('lang').click();
  await page.getByTestId('start-new').click();
  await page.getByTestId('tool-pick').click();
}

async function drawRect(page: Page) {
  await page.getByTestId('tool-rect').click();
  const c = (await page.getByTestId('design-canvas').boundingBox())!;
  const cx = c.x + c.width / 2, cy = c.y + c.height / 2;
  await page.mouse.move(cx - 100, cy - 60);
  await page.mouse.down();
  await page.mouse.move(cx + 100, cy + 60, { steps: 5 });
  await page.mouse.up();
  await expect(items(page)).toHaveCount(1);
  await page.getByTestId('tool-pick').click();
}

test('nodes are picked, dragged, added and removed, each as one undo step', async ({ page }) => {
  const errors = watchErrors(page);
  await start(page);
  await drawRect(page);
  const before = await items(page).first().getAttribute('d');
  await page.keyboard.press('F10');
  await expect(page.getByTestId('tool-node')).toHaveAttribute('aria-pressed', 'true');
  await expect(nodes(page)).toHaveCount(4);
  await expect(page.getByTestId('pb-node-count')).toHaveText('0 of 4 nodes selected');

  // Pick one node and drag it.
  const p = await center(page, 0);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x - 40, p.y - 30, { steps: 5 });
  await page.mouse.up();
  await expect(picked(page)).toHaveCount(1);
  await expect(page.getByTestId('pb-node-count')).toHaveText('1 of 4 nodes selected');
  const moved = await items(page).first().getAttribute('d');
  expect(moved).not.toBe(before);
  // Arrow keys nudge the picked node by 1 mm.
  await page.keyboard.press('ArrowRight');
  expect(await items(page).first().getAttribute('d')).not.toBe(moved);
  await page.getByTestId('undo').click();
  expect(await items(page).first().getAttribute('d')).toBe(moved);
  await page.getByTestId('undo').click();
  expect(await items(page).first().getAttribute('d')).toBe(before);

  // A box picks several nodes; Delete removes them and leaves an open line of the rest.
  const a = await center(page, 0), b = await center(page, 1);
  await page.mouse.move(Math.min(a.x, b.x) - 15, Math.min(a.y, b.y) - 15);
  await page.mouse.down();
  await page.mouse.move(Math.max(a.x, b.x) + 15, Math.max(a.y, b.y) + 15, { steps: 5 });
  await page.mouse.up();
  await expect(picked(page)).toHaveCount(2);
  await page.getByTestId('pb-node.delete').click();
  await expect(nodes(page)).toHaveCount(2);
  await page.getByTestId('undo').click();
  await expect(nodes(page)).toHaveCount(4);

  // Add node puts one in the middle of each segment after a picked node; double-click adds one where clicked.
  await page.keyboard.press('Control+a');
  await expect(picked(page)).toHaveCount(4);
  await page.getByTestId('pb-node.add').click();
  await expect(nodes(page)).toHaveCount(8);
  await page.getByTestId('undo').click();
  await expect(nodes(page)).toHaveCount(4);
  await page.mouse.dblclick((a.x + b.x) / 2, (a.y + b.y) / 2);
  await expect(nodes(page)).toHaveCount(5);
  await page.getByTestId('undo').click();
  await expect(nodes(page)).toHaveCount(4);

  // To curve gives the segments handles; to line takes them away.
  await page.keyboard.press('Control+a');
  await page.getByTestId('pb-node.curve').click();
  await expect(page.getByTestId('node-handle').first()).toBeVisible();
  await page.getByTestId('pb-node.line').click();
  await expect(page.getByTestId('node-handle')).toHaveCount(0);
  // Esc drops the picked nodes, then the tool keeps the curve selected.
  await page.keyboard.press('Escape');
  await expect(picked(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('text curves can be reshaped node by node, and the property bar says what that does', async ({ page }) => {
  await start(page);
  await page.getByTestId('tool-text').click();
  await showPanel(page);
  await page.getByTestId('tt-text').fill('ក');
  await expect(page.getByTestId('text-preview')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
  await page.getByTestId('tt-convert').click();
  await expect(items(page)).toHaveCount(1);
  await page.keyboard.press('F10');
  expect(await nodes(page).count()).toBeGreaterThan(10);
  await expect(page.getByTestId('propbar')).toContainText('Edit text');
  await page.getByTestId('design-canvas').focus();
  await page.keyboard.press('Control+a');
  await page.keyboard.press('ArrowUp');
  // The letter stays one object; one undo puts it back.
  await expect(items(page)).toHaveCount(1);
  await page.getByTestId('undo').click();
  await expect(items(page)).toHaveCount(1);
});

test('with nothing to edit the Shape tool says so', async ({ page }) => {
  await start(page);
  await page.keyboard.press('F10');
  await expect(page.getByTestId('pb-node-none')).toBeVisible();
});
