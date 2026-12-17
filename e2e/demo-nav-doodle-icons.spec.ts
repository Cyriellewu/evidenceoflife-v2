import { test, expect, type Page } from '@playwright/test';
import { goViaNav } from './support/phone';

// The phone's bottom row (pm-33): ink doodle icons with handwritten words,
// Day · Calendar · Map · Notes · Me, on every page, never covering content.
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

async function openDemo(page: Page, query = '') {
  await page.goto(`/demo-app${query}`);
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
}

test('the bottom row shows the doodle icons and words, and no ☰ menu exists', async ({ page }) => {
  await openDemo(page);
  const row = page.getByTestId('phone-tab-bar');
  await expect(row).toBeVisible();
  for (const name of ['sun', 'calendar', 'map', 'notepad', 'profile']) {
    await expect(row.getByTestId(`doodle-icon-${name}`).first()).toBeVisible();
  }
  await expect(row.getByRole('button')).toHaveText(['Day', 'Calendar', 'Map', 'Notes', 'Me']);
  // Upcoming, What to eat and Postmarks are not nav entries.
  for (const name of ['pin', 'bowl', 'stamp']) await expect(row.getByTestId(`doodle-icon-${name}`)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Open menu' })).toHaveCount(0);
  // Words are in the handwriting font, the row is solid (no glass blur).
  const family = await row.getByRole('button', { name: 'Notes' }).evaluate((el) => getComputedStyle(el).fontFamily);
  expect(family).toContain('LXGW WenKai');
  expect(await row.evaluate((el) => getComputedStyle(el).backdropFilter)).toBe('none');
  await page.screenshot({ path: process.env.NAV_SHOT ?? 'test-results/nav-bottom-row.png' });
});

test('every place is one tap away and stays lit; the row sits on top of nothing', async ({ page }) => {
  await openDemo(page);
  const row = page.getByTestId('phone-tab-bar');
  for (const name of ['Calendar', 'Map', 'Notes', 'Me', 'Day'] as const) {
    await goViaNav(page, name);
    await expect(row.getByRole('button', { name, exact: true })).toHaveAttribute('aria-current', 'page');
    const rowTop = (await row.boundingBox())!.y;
    // The page itself ends above the row (its scroller is shortened, not covered).
    const main = (await page.locator('main').boundingBox())!;
    expect(main.y + main.height, `page bottom on ${name}`).toBeLessThanOrEqual(rowTop + 1);
  }
});

test('the Day composer and its pane pill sit above the row; typing hides the row', async ({ page }) => {
  await openDemo(page);
  const row = page.getByTestId('phone-tab-bar');
  const rowTop = (await row.boundingBox())!.y;
  const input = page.getByPlaceholder(/Add a task/i).first();
  const inputBox = (await input.boundingBox())!;
  expect(inputBox.y + inputBox.height).toBeLessThan(rowTop);
  // pm-18: the collapsed pill names the pane instead of showing an icon.
  const chip = page.getByTestId('today-switcher-chip');
  await expect(chip).toHaveText('Tasks');
  const chipBox = (await chip.boundingBox())!;
  expect(chipBox.y + chipBox.height).toBeLessThan(rowTop);
  expect(chipBox.x + chipBox.width).toBeLessThanOrEqual(inputBox.x + 1);
  await input.focus();
  await expect(row).toHaveAttribute('aria-hidden', 'true');
  await input.blur();
  await expect(row).not.toHaveAttribute('aria-hidden', 'true');
});

test('?navLayout=b keeps four words and puts Me at the end as the avatar', async ({ page }) => {
  await openDemo(page, '?navLayout=b');
  const row = page.getByTestId('phone-tab-bar');
  await expect(row).toHaveAttribute('data-layout', 'b');
  await row.getByRole('button', { name: 'Me', exact: true }).click();
  await expect(page.getByTestId('profile-hero')).toBeVisible();
  await expect(row.getByTestId('phone-tab-profile')).toHaveAttribute('aria-current', 'page');
});

test('Settings is the last line of Profile, not a gear on the cover photo (pm-17)', async ({ page }) => {
  await openDemo(page);
  await goViaNav(page, 'Me');
  await expect(page.getByTestId('profile-hero').getByRole('button', { name: 'Settings' })).toHaveCount(0);
  const settings = page.getByTestId('profile-settings-row');
  await settings.scrollIntoViewIfNeeded();
  const box = (await settings.boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual((await page.getByTestId('phone-tab-bar').boundingBox())!.y);
  await settings.click();
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
});
