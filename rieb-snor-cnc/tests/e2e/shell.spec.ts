import { expect, test, type Page } from '@playwright/test';
import { goTo, menuCommand, showPanel, view } from './nav';

/**
 * The workspace frame: menus and the document on top, the property bar under them, the toolbox on the left, the
 * canvas, one Properties panel on the right and the status bar at the bottom.
 */

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(String(e)));
  return errors;
}

async function start(page: Page, lang: 'en' | 'km' = 'en') {
  await page.goto('/');
  await expect(page.getByTestId('app')).toBeVisible();
  if (lang === 'en') await page.getByTestId('lang').click();
  await expect(page.getByTestId('home')).toBeVisible();
  await page.getByTestId('start-new').click();
  await expect(page.getByTestId('design-workspace')).toBeVisible();
  // New starts with the Text tool, its text box open (over the canvas on tablets and phones); these tests start from the
  // Pick tool with the canvas clear.
  const scrim = page.getByTestId('props-scrim');
  if (await scrim.isVisible()) await scrim.click({ position: { x: 5, y: 5 } });
  await page.getByTestId('tool-pick').click();
}

const items = (page: Page) => page.getByTestId('design-canvas').locator('path.v-item');
const box = async (page: Page, id: string) => (await page.getByTestId(id).boundingBox())!;

async function drawRect(page: Page, dx = 0) {
  await page.getByTestId('tool-rect').click();
  const c = await box(page, 'design-canvas');
  const cx = c.x + c.width / 2 + dx, cy = c.y + c.height / 2;
  await page.mouse.move(cx - 60, cy - 40);
  await page.mouse.down();
  await page.mouse.move(cx + 60, cy + 40, { steps: 4 });
  await page.mouse.up();
}

test('menus on top, the property bar, the toolbox on the left, one Properties panel on the right, the status bar', async ({ page }) => {
  const errors = watchErrors(page);
  await start(page);
  const menus = page.getByTestId('design-menubar').locator('[role="menuitem"][aria-haspopup]');
  await expect(menus).toHaveText(['File', 'Edit', 'View', 'Text', 'Object', 'Arrange', 'CNC', 'Window', 'Help']);
  await expect(page.getByTestId('brand')).toContainText('រៀបអក្សរ CNC');
  for (const v of ['design', 'cut'] as const) {
    await view(page, v);
    const canvas = await box(page, v === 'design' ? 'design-canvas' : 'canvas');
    const tools = await box(page, 'toolbox'), panel = await box(page, 'inspector'), bar = await box(page, 'propbar'), status = await box(page, 'statusbar');
    expect(tools.x, v).toBeLessThan(1);
    expect(tools.x + tools.width).toBeLessThanOrEqual(canvas.x + 1);
    expect(panel.x).toBeGreaterThanOrEqual(canvas.x + canvas.width - 1);
    expect(panel.x + panel.width).toBeGreaterThan(1440 - 2);
    expect(bar.y + bar.height).toBeLessThanOrEqual(canvas.y + 1);
    expect(status.y).toBeGreaterThanOrEqual(canvas.y + canvas.height - 1);
    expect(status.y + status.height).toBeGreaterThan(900 - 2);
    // One Properties panel, whatever the view.
    await expect(page.getByTestId('inspector')).toHaveCount(1);
  }
  expect(errors).toEqual([]);
});

test('the property bar follows the tool and the selection without moving the canvas', async ({ page }) => {
  const errors = watchErrors(page);
  await start(page);
  const canvasY = (await box(page, 'design-canvas')).y, barH = (await box(page, 'propbar')).height;
  const same = async (what: string) => {
    expect((await box(page, 'design-canvas')).y, what).toBe(canvasY);
    expect((await box(page, 'propbar')).height, what).toBe(barH);
  };
  await expect(page.getByTestId('pb-page')).toBeVisible();
  await same('page');
  await page.getByTestId('toolslot-polygon').click();
  await page.getByTestId('flyout-tool-polygon').click();
  await expect(page.getByTestId('opt-sides')).toBeVisible();
  await page.getByTestId('opt-sides').fill('7');
  await same('polygon');
  await drawRect(page);
  await expect(items(page)).toHaveCount(1);
  await page.getByTestId('tool-pick').click();
  await expect(page.getByTestId('pb-size')).toContainText('×');
  await expect(page.getByTestId('pb-cnc.send')).toBeEnabled();
  await same('selection');
  await page.keyboard.press('F10');
  await expect(page.getByTestId('pb-node-count')).toContainText('4');
  await same('shape tool');
  await page.getByTestId('tool-zoom').click();
  await expect(page.getByTestId('pb-zoom')).toContainText('%');
  await same('zoom tool');
  await page.getByTestId('tool-text').click();
  await expect(page.getByTestId('pb-text.convert')).toBeVisible();
  await same('text tool');
  expect(errors).toEqual([]);
});

test('Properties shows the sections that apply, with one open, and nothing typed in two places', async ({ page }) => {
  await start(page);
  await showPanel(page);
  // Nothing selected: the document.
  await expect(page.getByTestId('ins-toggle-document')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByTestId('ins-toggle-layers')).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByTestId('props-size')).toHaveCount(0);
  // A selection: position and size open, the rest folded.
  await drawRect(page);
  await page.getByTestId('tool-pick').click();
  await expect(page.getByTestId('ins-toggle-size')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByTestId('ins-toggle-transform')).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByTestId('props-document')).toHaveCount(0);
  // The property bar's size chip opens the same field; there is one width field.
  await page.getByTestId('pb-size').click();
  await expect(page.getByTestId('design-prop-w')).toHaveCount(1);
  // Drawing tools keep their options on the property bar only.
  await page.getByTestId('toolslot-polygon').click();
  await page.getByTestId('flyout-tool-star').click();
  await expect(page.getByTestId('opt-points')).toHaveCount(1);
  await expect(page.getByTestId('inspector').getByTestId('opt-points')).toHaveCount(0);
  // The Text tool: the text.
  await page.getByTestId('tool-text').click();
  await expect(page.getByTestId('ins-toggle-text')).toHaveAttribute('aria-expanded', 'true');
});

test('Ctrl+B folds the panel and the canvas widens, in both views', async ({ page }) => {
  await start(page);
  const w0 = (await box(page, 'design-canvas')).width;
  await page.getByTestId('design-canvas').focus();
  await page.keyboard.press('Control+b');
  await expect(page.getByTestId('inspector')).toBeHidden();
  expect((await box(page, 'design-canvas')).width).toBeGreaterThan(w0 + 200);
  await page.getByTestId('show-panel').click();
  await expect(page.getByTestId('inspector')).toBeVisible();
  await view(page, 'cut');
  const s0 = (await box(page, 'canvas')).width;
  await page.getByTestId('hide-panel').click();
  expect((await box(page, 'canvas')).width).toBeGreaterThan(s0 + 200);
  await page.keyboard.press('Control+b');
  await expect(page.getByTestId('inspector')).toBeVisible();
  // The choice is kept after a reload.
  await page.getByTestId('hide-panel').click();
  await page.reload();
  await view(page, 'design');
  await expect(page.getByTestId('inspector')).toBeHidden();
});

test('tooltips name the tool and its shortcut; flyouts hold related tools', async ({ page }) => {
  await start(page);
  await page.getByTestId('tool-rect').hover();
  await expect(page.getByTestId('tooltip')).toBeVisible();
  await expect(page.getByTestId('tooltip').locator('kbd')).toHaveText('F6');
  await page.getByTestId('toolslot-zoom').click();
  await expect(page.getByTestId('flyout-zoom')).toBeVisible();
  await page.getByTestId('flyout-tool-pan').click();
  await expect(page.getByTestId('tool-pan')).toHaveAttribute('aria-pressed', 'true');
});

test('the status bar shows the cursor, the selection in the chosen unit, the zoom and the save state', async ({ page }) => {
  await start(page);
  const c = await box(page, 'design-canvas');
  await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2);
  await expect(page.getByTestId('design-cursor')).toContainText(/\d/);
  await drawRect(page);
  await page.getByTestId('tool-pick').click();
  await expect(page.getByTestId('design-selection')).toContainText('mm');
  await page.getByTestId('sb-unit').selectOption('cm');
  await expect(page.getByTestId('design-selection')).toContainText('cm');
  await expect(page.getByTestId('pb-size')).toContainText('cm');
  await page.getByTestId('sb-unit').selectOption('mm');
  await expect(page.getByTestId('design-zoom')).toContainText('%');
  await expect(page.getByTestId('sb-objects')).toContainText('1');
  await expect(page.getByTestId('status-save')).toHaveClass(/saved|saving/);
  await page.getByTestId('status-machine').click();
  await expect(page.getByTestId('machine-modal')).toBeVisible();
});

test('the Simulation timeline is shown from the Window menu and the choice is kept', async ({ page }) => {
  await start(page);
  await view(page, 'cut');
  await page.getByTestId('empty-sample').click();
  await page.getByTestId('pb-nest').click();
  await expect(page.getByTestId('pb-nest')).toBeEnabled({ timeout: 60_000 });
  await expect(page.getByTestId('bottom-timeline')).toBeVisible({ timeout: 30_000 });
  await menuCommand(page, 'window', 'window.bottom');
  await expect(page.getByTestId('bottom-timeline')).toHaveCount(0);
  await expect(page.getByTestId('statusbar')).toBeVisible();
  await page.reload();
  await view(page, 'cut');
  await expect(page.getByTestId('sheet-label')).toContainText('1');
  await expect(page.getByTestId('bottom-timeline')).toHaveCount(0);
  await menuCommand(page, 'window', 'window.bottom');
  await expect(page.getByTestId('bottom-timeline')).toBeVisible();
});

for (const [width, height] of [[1920, 1080], [1366, 768], [1024, 768], [768, 1024], [390, 844], [360, 800]] as const) {
  test(`no sideways scrolling, and the panel never hides the work by surprise, at ${width}×${height}`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.setViewportSize({ width, height });
    await start(page, 'km');
    const noScroll = async (where: string) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), where).toBe(0);
    for (const v of ['design', 'cut'] as const) {
      await view(page, v);
      await noScroll(v);
      const tools = await box(page, 'toolbox'), top = await box(page, 'topbar');
      expect(tools.x + tools.width, v).toBeLessThanOrEqual(width + 1);
      expect(tools.y + tools.height, v).toBeLessThanOrEqual(height + 1);
      expect(top.width).toBeLessThanOrEqual(width);
      // Every top-bar control is on screen.
      for (const b of await page.getByTestId('topbar').locator('button:visible').all()) {
        const r = (await b.boundingBox())!;
        expect(r.x + r.width, `${v} top bar`).toBeLessThanOrEqual(width + 1);
      }
    }
    await view(page, 'design');
    const canvas = await box(page, 'design-canvas');
    await showPanel(page);
    const panel = await box(page, 'inspector');
    if (width >= 1024) {
      // Docked beside the canvas.
      expect(panel.x).toBeGreaterThanOrEqual(canvas.x + canvas.width - 1);
    } else {
      // Over the canvas, with a scrim that closes it.
      await expect(page.getByTestId('props-scrim')).toBeVisible();
      expect(panel.x + panel.width).toBeLessThanOrEqual(width + 1);
      await noScroll('drawer');
      await page.getByTestId('props-scrim').click({ position: { x: 5, y: 5 } });
      await expect(page.getByTestId('inspector')).toBeHidden();
    }
    if (width < 600) {
      // Phones: the tools run along the bottom, under the canvas.
      const tools = await box(page, 'toolbox');
      expect(tools.y).toBeGreaterThanOrEqual(canvas.y + canvas.height - 1);
    }
    await goTo(page, 'home');
    await noScroll('start');
    expect(errors).toEqual([]);
  });
}
