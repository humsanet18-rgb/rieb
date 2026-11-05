import { expect, type Page } from '@playwright/test';

/**
 * Places in the app. `design` and the cut sections are views of the open document: Design, and Nest & Cut with one
 * section of its Properties panel open. The rest are the Start screen, the Open window, the workshop and Options.
 */
export type Section = 'home' | 'design' | 'import' | 'nest' | 'machine-section' | 'path' | 'editor' | 'export-section' | 'projects' | 'shop' | 'settings';
/** Tools that open in a window over the workspace. */
export type ModalTool = 'import-svg' | 'text' | 'machine' | 'gcode' | 'export';
/** The sections of the Nest & Cut Properties panel. */
export type CutSection = 'pieces' | 'nesting' | 'machine' | 'path' | 'simulate' | 'export';

const MODAL_ID: Record<ModalTool, string> = { 'import-svg': 'import-modal', text: 'text-modal', machine: 'machine-modal', gcode: 'gcode-modal', export: 'export-modal' };
const CUT: Partial<Record<Section, CutSection>> = { import: 'pieces', nest: 'nesting', 'machine-section': 'machine', path: 'path', editor: 'simulate', 'export-section': 'export' };

/**
 * Leaves every open window the way a user would: Apply when the window allows it, otherwise close it and accept losing
 * the changes; a question asked on its own is cancelled.
 */
export async function closeModals(page: Page) {
  const open = page.locator('dialog.modal[open]');
  for (let i = 0; i < 4 && await open.count(); i++) {
    const modal = open.last();
    // A question on its own (Save As asks for a name): cancel it.
    const cancel = modal.getByTestId('confirm-no');
    if (await cancel.isVisible() && !(await modal.getByTestId('modal-close').count())) { await cancel.click(); continue; }
    const apply = modal.getByTestId('modal-apply');
    if (await apply.count() && await apply.isEnabled()) await apply.click();
    else {
      await modal.getByTestId('modal-close').first().click();
      // A window that is still working says so and offers to stop; stop it, then close.
      const stop = modal.getByTestId('modal-stop');
      if (await stop.isVisible()) { await stop.click(); await modal.getByTestId('modal-close').first().click(); }
      const yes = page.getByTestId('confirm-yes');
      if (await yes.isVisible()) await yes.click();
    }
  }
  await expect(open).toHaveCount(0);
}

/** Runs a command from the top bar's menus; on narrow screens the menus open from the ☰ button first. */
export async function menuCommand(page: Page, menu: string, id: string) {
  const button = page.getByTestId(`menu-${menu}`);
  if (!(await button.isVisible())) await page.getByTestId('top-menus').click();
  await button.click();
  await page.getByTestId(`cmd-${id}`).click();
}

/** Shows the Properties panel: docked on wide screens, over the canvas on tablets and phones. */
export async function showPanel(page: Page) {
  if (!(await page.getByTestId('inspector').isVisible())) await page.getByTestId('show-panel').click();
  await expect(page.getByTestId('inspector')).toBeVisible();
}

/** Opens one section of the Properties panel (folding sections stay as they are). */
export async function openSection(page: Page, id: string) {
  await showPanel(page);
  const toggle = page.getByTestId(`ins-toggle-${id}`);
  if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
}

/** Switches the open document to Design or Nest & Cut with the tabs in the top bar. */
export async function view(page: Page, which: 'design' | 'cut') {
  const tab = page.getByTestId(`view-${which}`);
  if (!(await tab.isVisible())) await page.getByTestId('brand').click();
  if (await tab.getAttribute('aria-selected') !== 'true') await tab.click();
  await expect(page.getByTestId(which === 'design' ? 'design-workspace' : 'canvas')).toBeVisible();
}

/** Opens a place or a tool window the way a user would: the view tabs, the Properties panel or the menus. */
export async function goTo(page: Page, target: Section | ModalTool) {
  await closeModals(page);
  const cut = CUT[target as Section];
  if (target === 'design') await view(page, 'design');
  else if (cut) { await view(page, 'cut'); await openSection(page, cut); }
  else if (target === 'home') await page.getByTestId('brand').click();
  else if (target === 'projects') await menuCommand(page, 'file', 'file.open');
  else if (target === 'shop') await menuCommand(page, 'file', 'window.shop');
  else if (target === 'settings') await menuCommand(page, 'edit', 'file.preferences');
  else if (target === 'machine' || target === 'gcode') {
    await view(page, 'cut');
    await openSection(page, target === 'machine' ? 'machine' : 'simulate');
    await page.getByTestId(target === 'machine' ? 'open-machine' : 'dock-gcode').click();
  } else if (target === 'export') await menuCommand(page, 'cnc', 'cnc.export');
  else if (target === 'import-svg' || target === 'text') {
    await view(page, 'cut');
    await openSection(page, 'pieces');
    await page.getByTestId(target === 'text' ? 'open-text' : 'open-import').click();
  }
  if (target in MODAL_ID) await expect(page.getByTestId(MODAL_ID[target as ModalTool])).toBeVisible();
  if (target === 'projects') await expect(page.getByTestId('projects')).toBeVisible();
  if (target === 'settings') await expect(page.getByTestId('design-options')).toBeVisible();
}

/** The nesting window, where sheet, arrangement and clamp settings live. */
export async function openNesting(page: Page) {
  await goTo(page, 'nest');
  await page.getByTestId('open-nesting').click();
  await expect(page.getByTestId('nest-modal')).toBeVisible();
}

/** Applies the open window and waits for it to close. */
export async function apply(page: Page) {
  await expect(page.getByTestId('modal-apply')).toBeEnabled({ timeout: 30_000 });
  await page.getByTestId('modal-apply').click();
  await expect(page.locator('dialog.modal[open]')).toHaveCount(0);
}
