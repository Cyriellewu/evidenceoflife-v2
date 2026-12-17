import { test, expect } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

test('mobile drawer shows hand-drawn doodle nav icons', async ({ page }) => {
  await page.goto('/demo-app');
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Open menu' }).focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  for (const name of ['sun', 'calendar', 'map', 'notepad']) {
    await expect(dialog.getByTestId(`doodle-icon-${name}`).first()).toBeVisible();
  }
  await expect(dialog.getByRole('button', { name: /^Notes/ })).toBeVisible();
  // Upcoming, What to eat and Postmarks left the drawer: no pin / bowl / stamp rows.
  for (const name of ['pin', 'bowl', 'stamp']) {
    await expect(dialog.getByTestId(`doodle-icon-${name}`)).toHaveCount(0);
  }
  await page.waitForTimeout(800);
  await page.screenshot({ path: process.env.NAV_SHOT ?? 'test-results/nav-drawer.png' });
});

test('drawer labels use the app body font', async ({ page }) => {
  await page.goto('/demo-app');
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Open menu' }).focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  const labels = dialog.getByTestId('nav-label');
  await expect(labels.first()).toBeVisible();
  const families = await labels.evaluateAll(els => els.map(el => getComputedStyle(el).fontFamily));
  expect(families.length).toBeGreaterThanOrEqual(5);
  for (const f of families) expect(f).toContain('Source Serif 4');
  const brand = await dialog.getByTestId('drawer-wordmark').evaluate(el => getComputedStyle(el).fontFamily);
  expect(brand).toContain('Nanum Pen Script');
});
