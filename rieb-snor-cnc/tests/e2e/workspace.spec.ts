import { expect, test, type Page } from '@playwright/test';
import { goTo } from './nav';

async function start(page: Page) {
  await page.goto('/');
  await expect(page.getByTestId('app')).toBeVisible();
  await page.getByTestId('lang').click();
  await goTo(page, 'design');
  await expect(page.getByTestId('design-workspace')).toBeVisible();
}

async function dragOnCanvas(page: Page, from: [number, number], to: [number, number]) {
  const box = (await page.getByTestId('design-canvas').boundingBox())!;
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  await page.mouse.move(cx + from[0], cy + from[1]);
  await page.mouse.down();
  await page.mouse.move(cx + to[0], cy + to[1], { steps: 6 });
  await page.mouse.up();
}

test('toolbox slots hold related tools in flyouts, like CorelDRAW', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(String(e)));
  await start(page);
  // One column of slots; Star is inside the Polygon slot.
  await expect(page.getByTestId('tool-star')).toHaveCount(0);
  await page.getByTestId('toolslot-polygon').click();
  await expect(page.getByTestId('flyout-polygon')).toBeVisible();
  await page.getByTestId('flyout-tool-star').click();
  await expect(page.getByTestId('flyout-polygon')).toHaveCount(0);
  // The slot now shows the tool last used from it.
  await expect(page.getByTestId('tool-star')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('tool-polygon')).toHaveCount(0);
  // Right-click opens the flyout too; Escape closes it.
  await page.getByTestId('tool-star').click({ button: 'right' });
  await expect(page.getByTestId('flyout-polygon')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('flyout-polygon')).toHaveCount(0);
  // A shortcut picks a tool in a flyout and the slot follows.
  await page.getByTestId('design-canvas').focus();
  await page.keyboard.press('n');
  await expect(page.getByTestId('tool-line')).toHaveAttribute('aria-pressed', 'true');
  expect(errors).toEqual([]);
});

test('the property bar follows the tool and the selection', async ({ page }) => {
  await start(page);
  // Nothing selected: the page and grid.
  await expect(page.getByTestId('pb-page-w')).toBeVisible();
  await page.getByTestId('tool-rect').click();
  await expect(page.getByTestId('pb-page-w')).toHaveCount(0);
  await dragOnCanvas(page, [-80, -40], [40, 40]);
  // A drawn shape is selected: position, size and shaping.
  await expect(page.getByTestId('pb-w')).toBeVisible();
  await page.getByTestId('pb-ratio').click();
  await page.getByTestId('pb-w').fill('150');
  await page.getByTestId('pb-w').press('Enter');
  await expect(page.getByTestId('pb-w')).toHaveValue('150');
  await expect(page.getByTestId('design-prop-w')).toHaveValue('150');
  await expect(page.getByTestId('pb-vector.join')).toBeVisible();
  // One undo step for the resize.
  await page.getByTestId('undo').click();
  await expect(page.getByTestId('pb-w')).not.toHaveValue('150');
  // Text tool: type settings on the bar.
  await page.getByTestId('tool-text').click();
  await expect(page.getByTestId('pb-font')).toHaveValue('rieb-cnc-khmer');
  await page.getByTestId('pb-height').fill('80');
  await page.getByTestId('pb-height').press('Enter');
  await expect(page.getByTestId('tt-height')).toHaveValue('80');
});

test('Options window: categories on the left, settings apply at once', async ({ page }) => {
  await start(page);
  await page.getByTestId('design-canvas').focus();
  await page.keyboard.press('Control+Alt+o');
  await expect(page.getByTestId('design-options')).toBeVisible();
  await page.getByTestId('opts-cat-page').click();
  await page.getByTestId('opts-grid').fill('25');
  await page.getByTestId('opts-grid').blur();
  await page.getByTestId('opts-cat-production').click();
  await page.getByTestId('opts-gap').fill('12');
  await page.getByTestId('opts-gap').blur();
  await page.getByTestId('opts-cat-workspace').click();
  await page.getByTestId('opts-mode').selectOption('advanced');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('design-options')).toHaveCount(0);
  await expect(page.getByTestId('opt-grid')).toHaveValue('25');
  // Advanced mode shows the extra tools in the Polygon flyout.
  await page.getByTestId('toolslot-polygon').click();
  await expect(page.getByTestId('flyout-tool-spiral')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByTestId('workflow-arrange').click();
  await expect(page.getByTestId('dn-gap')).toHaveValue('12');
});
