import { test, expect, type Page } from '@playwright/test';
import { goViaNav, openDrawer, openDrawerByKeyboard, showTasksIfPhone } from './support/phone';

// The phone's side drawer (owner reverted the bottom row): ink doodle icons with
// handwritten words, Day · Calendar · Map, then Me last (Notes is a sticky on Day). It opens by a
// left-edge swipe only: no visible opener (no ☰, doodle or logo), no bottom row.
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

async function openDemo(page: Page) {
  await page.goto('/demo-app');
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
}

test('the drawer shows the doodle icons and handwritten words in order; no bottom row, no visible opener', async ({ page }) => {
  await openDemo(page);
  await expect(page.getByTestId('phone-tab-bar')).toHaveCount(0);
  // No logo, ☰ or doodle opener: the keyboard-only button is clipped to nothing until focused.
  await expect(page.getByTestId('menu-opener-mark')).toHaveCount(0);
  const opener = page.getByTestId('mobile-menu-button');
  await expect(opener.locator('img, svg')).toHaveCount(0);
  expect((await opener.boundingBox())!.width).toBeLessThanOrEqual(1);
  expect(await page.locator('body').innerText()).not.toContain('☰');
  await openDrawer(page);
  const drawer = page.getByRole('dialog');
  for (const name of ['sun', 'calendar', 'map', 'profile']) {
    await expect(drawer.getByTestId(`doodle-icon-${name}`).first()).toBeVisible();
  }
  await expect(drawer.getByRole('button')).toHaveText(['Day', 'Calendar', 'Map', 'Me']);
  // Upcoming, What to eat, Postmarks and Notes are not nav entries.
  for (const name of ['pin', 'bowl', 'stamp', 'notepad']) await expect(drawer.getByTestId(`doodle-icon-${name}`)).toHaveCount(0);
  const family = await drawer.getByRole('button', { name: 'Map' }).getByTestId('nav-label').evaluate((el) => getComputedStyle(el).fontFamily);
  expect(family).toContain('LXGW WenKai');
  await page.waitForTimeout(500);
  await page.screenshot({ path: process.env.NAV_SHOT ?? 'test-results/nav-drawer.png' });
});

test('every place is one tap away from the drawer and stays lit', async ({ page }) => {
  await openDemo(page);
  for (const name of ['Calendar', 'Map', 'Me', 'Day'] as const) {
    await goViaNav(page, name);
    await openDrawer(page);
    await expect(page.getByRole('dialog').getByRole('button', { name, exact: true })).toHaveAttribute('aria-current', 'page');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
});

test('keyboard users still open the drawer: Open menu shows on focus, clear of the artwork', async ({ page }) => {
  await openDemo(page);
  const opener = page.getByTestId('mobile-menu-button');
  await opener.focus();
  const box = (await opener.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(44);
  const art = (await page.getByTestId('today-header').locator('img').first().boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(art.x + art.width);
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  await page.keyboard.press('Escape');
  await openDrawerByKeyboard(page);
});

test('the Day composer and its pane pill sit at the bottom edge, fully on screen', async ({ page }) => {
  await openDemo(page);
  await showTasksIfPhone(page);
  const vh = page.viewportSize()!.height;
  const input = page.getByPlaceholder(/Add a task/i).first();
  const inputBox = (await input.boundingBox())!;
  expect(inputBox.y + inputBox.height).toBeLessThanOrEqual(vh);
  // No reserved bottom-row gap: the composer rests near the bottom edge.
  expect(vh - (inputBox.y + inputBox.height)).toBeLessThan(40);
  // pm-18: the collapsed pill names the pane instead of showing an icon.
  const chip = page.getByTestId('today-switcher-chip');
  await expect(chip).toHaveText('Tasks');
  const chipBox = (await chip.boundingBox())!;
  expect(chipBox.y + chipBox.height).toBeLessThanOrEqual(vh);
  expect(chipBox.x + chipBox.width).toBeLessThanOrEqual(inputBox.x + 1);
});

test('Settings is the last line of Profile, not a gear on the cover photo (pm-17); nothing sits on the photo', async ({ page }) => {
  await openDemo(page);
  await goViaNav(page, 'Me');
  const hero = page.getByTestId('profile-hero');
  await expect(hero.getByRole('button', { name: 'Settings' })).toHaveCount(0);
  await expect(page.getByTestId('mobile-opener-line')).toHaveCount(0);
  await expect(page.getByTestId('menu-opener-mark')).toHaveCount(0);
  const settings = page.getByTestId('profile-settings-row');
  await settings.scrollIntoViewIfNeeded();
  const box = (await settings.boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  await settings.click();
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
});
