import { expect, test, type Page } from '@playwright/test';
import { goTo, showPanel } from './nav';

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

test('Properties follows the tool and the selection', async ({ page }) => {
  await start(page);
  await showPanel(page);
  // Nothing selected: the document, with the page size.
  await expect(page.getByTestId('inspector-title')).toHaveText('Properties');
  await expect(page.getByTestId('design-page-w')).toBeVisible();
  // A drawing tool keeps Properties on the document; its own options are on the property bar.
  await page.getByTestId('tool-rect').click();
  await expect(page.getByTestId('design-page-w')).toBeVisible();
  await dragOnCanvas(page, [-80, -40], [40, 40]);
  // The drawn shape is selected: its position and size.
  await expect(page.getByTestId('design-prop-w')).toBeVisible();
  await page.getByTestId('tool-pick').click();
  await expect(page.getByTestId('inspector-title')).toHaveText('Rectangle');
  await page.getByTestId('design-prop-ratio').click();
  await page.getByTestId('design-prop-w').fill('150');
  await page.getByTestId('design-prop-w').press('Enter');
  await expect(page.getByTestId('design-prop-w')).toHaveValue('150');
  // One undo step for the resize.
  await page.getByTestId('undo').click();
  await expect(page.getByTestId('design-prop-w')).not.toHaveValue('150');
  // Another section for the same selection opens beside it; the canvas is untouched.
  await page.getByTestId('ins-toggle-curves').click();
  await expect(page.getByTestId('props-curves')).toContainText('Join');
  await expect(page.getByTestId('selection-box')).toBeVisible();
  // Deselecting goes back to the document.
  await page.getByTestId('design-canvas').focus();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('design-page-w')).toBeVisible();
  // Text tool: the text and its settings.
  await page.getByTestId('tool-text').click();
  await expect(page.getByTestId('tt-font')).toHaveValue('rieb-cnc-khmer');
  await page.getByTestId('tt-height').fill('80');
  await page.getByTestId('tt-height').press('Enter');
  await expect(page.getByTestId('tt-height')).toHaveValue('80');
});

test('Options holds preferences only, in categories, and they apply at once', async ({ page }) => {
  await start(page);
  await page.getByTestId('design-canvas').focus();
  await page.keyboard.press('Control+Alt+o');
  await expect(page.getByTestId('design-options')).toBeVisible();
  for (const cat of ['fonts', 'customize', 'storage', 'workspace']) {
    await page.getByTestId(`opts-cat-${cat}`).click();
    await expect(page.getByTestId(`opts-cat-${cat}`)).toHaveAttribute('aria-current', 'page');
  }
  // Values of the document are not here: they have one home in Properties.
  await expect(page.getByTestId('design-options').locator('[data-testid="opts-grid"], [data-testid="opts-gap"], [data-testid="design-page-w"]')).toHaveCount(0);
  await page.getByTestId('opts-unit').selectOption('cm');
  await page.getByTestId('opts-mode').selectOption('advanced');
  await page.getByTestId('opts-strip').check();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('design-options')).toHaveCount(0);
  await expect(page.getByTestId('sb-unit')).toHaveValue('cm');
  await expect(page.getByTestId('design-toolbar')).toBeVisible();
  // Advanced mode shows the extra tools in the Polygon flyout.
  await page.getByTestId('toolslot-polygon').click();
  await expect(page.getByTestId('flyout-tool-spiral')).toBeVisible();
  await page.keyboard.press('Escape');
  // The same window from the Start screen, with the Font Studio and storage.
  await goTo(page, 'home');
  await goTo(page, 'settings');
  await page.getByTestId('opts-cat-fonts').click();
  await page.getByTestId('settings-font-studio').click();
  await expect(page.getByTestId('font-studio')).toBeVisible();
  await page.keyboard.press('Escape');
  await goTo(page, 'settings');
  await page.getByTestId('opts-cat-storage').click();
  await expect(page.getByTestId('settings-clear')).toBeVisible();
});

test('Arrange letters previews the rows on the canvas and applies them as one undo step', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(String(e)));
  await start(page);
  // Two shapes, the second one lower and to the left.
  await page.getByTestId('tool-rect').click();
  await dragOnCanvas(page, [60, -60], [120, 0]);
  await page.getByTestId('tool-rect').click();
  await dragOnCanvas(page, [-160, 20], [-120, 60]);
  await page.getByTestId('tool-pick').click();
  await page.getByTestId('design-canvas').focus();
  await page.keyboard.press('Control+a');
  const box = await page.getByTestId('selection-box').boundingBox();
  await page.getByTestId('menu-arrange').click();
  await page.getByTestId('cmd-layout.arrange').click();
  await expect(page.getByTestId('arrange-panel')).toBeVisible();
  // A preview only: the outlines show, the shapes have not moved.
  await expect(page.getByTestId('arrange-ghost')).toBeVisible();
  await page.getByTestId('ar-equal').check();
  await page.getByTestId('ar-height').fill('50');
  await page.getByTestId('ar-height').blur();
  await page.getByTestId('ar-colgap').fill('5');
  await page.getByTestId('ar-colgap').blur();
  await expect(page.getByTestId('ar-result')).toContainText('Objects: 2 · rows: 1');
  expect(await page.getByTestId('selection-box').boundingBox()).toEqual(box);
  await page.getByTestId('ar-apply').click();
  await expect(page.getByTestId('arrange-panel')).toHaveCount(0);
  await expect(page.getByTestId('arrange-ghost')).toHaveCount(0);
  await expect(page.getByTestId('design-prop-h')).toHaveValue('50');
  // One undo puts both back.
  await page.getByTestId('design-canvas').focus();
  await page.keyboard.press('Control+z');
  await expect(page.getByTestId('design-prop-h')).not.toHaveValue('50');
  expect(errors).toEqual([]);
});

test('the Measure tool reads distance and angle in the chosen unit and adds nothing to the design', async ({ page }) => {
  await start(page);
  await page.getByTestId('design-canvas').focus();
  await page.keyboard.press('u');
  await expect(page.getByTestId('tool-measure')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('propbar')).toContainText('Measure');
  // Straight up, with Shift: 90°.
  const box = (await page.getByTestId('design-canvas').boundingBox())!;
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.keyboard.down('Shift');
  await page.mouse.move(cx + 4, cy - 150, { steps: 5 });
  await page.keyboard.up('Shift');
  await page.mouse.up();
  const label = page.getByTestId('measure-label');
  await expect(label).toContainText('90.0°');
  await expect(label).toContainText(/\d mm/);
  const mm = parseFloat((await label.locator('b').innerText()).replace(/[^\d.]/g, ''));
  expect(mm).toBeGreaterThan(0);
  // Nothing was drawn or selected.
  await expect(page.getByTestId('selection-box')).toHaveCount(0);
  await expect(page.getByTestId('design-page').locator('xpath=..').locator('[data-layer] > *')).toHaveCount(0);
  // The same line in cm reads a tenth.
  await page.getByTestId('sb-unit').selectOption('cm');
  await page.getByTestId('design-canvas').focus();
  await page.keyboard.press('u');
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.keyboard.down('Shift');
  await page.mouse.move(cx + 4, cy - 150, { steps: 5 });
  await page.keyboard.up('Shift');
  await page.mouse.up();
  const cm = parseFloat((await label.locator('b').innerText()).replace(/[^\d.]/g, ''));
  expect(cm).toBeCloseTo(mm / 10, 1);
  await expect(label).toContainText(' cm');
  // Another tool clears the reading.
  await page.getByTestId('tool-pick').click();
  await expect(label).toHaveCount(0);
});

test('Check before cutting lists overlaps and open lines, and its fixes clear them', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(String(e)));
  await start(page);
  // Two overlapping rectangles and an open V.
  await page.getByTestId('tool-rect').click();
  await dragOnCanvas(page, [-150, -60], [-50, 20]);
  await page.getByTestId('tool-rect').click();
  await dragOnCanvas(page, [-80, -30], [0, 50]);
  await page.getByTestId('design-canvas').focus();
  await page.keyboard.press('q');
  const box = (await page.getByTestId('design-canvas').boundingBox())!;
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  await page.mouse.click(cx + 80, cy - 40);
  await page.mouse.click(cx + 120, cy + 40);
  await page.mouse.click(cx + 160, cy - 40);
  await page.keyboard.press('Enter');
  await page.getByTestId('tool-pick').click();
  await page.getByTestId('menu-cnc').click();
  await page.getByTestId('cmd-cnc.check').click();
  await expect(page.getByTestId('check-panel')).toContainText('Objects checked: 3');
  await expect(page.getByTestId('chk-overlap')).toContainText('overlapping objects: 1');
  await expect(page.getByTestId('chk-open')).toContainText('open line: 1');
  // Show selects the objects; the panel stays.
  await page.getByTestId('chk-overlap-select').click();
  await expect(page.getByTestId('design-selection')).toContainText('2 selected');
  await page.getByTestId('chk-overlap-fix').click();
  await expect(page.getByTestId('chk-overlap')).toHaveCount(0);
  await page.getByTestId('chk-open-fix').click();
  await expect(page.getByTestId('check-ok')).toBeVisible();
  await expect(page.getByTestId('check-panel')).toContainText('Objects checked: 2');
  // Each fix was one undo step.
  await page.getByTestId('design-canvas').focus();
  await page.keyboard.press('Control+z');
  await expect(page.getByTestId('chk-open')).toBeVisible();
  expect(errors).toEqual([]);
});
