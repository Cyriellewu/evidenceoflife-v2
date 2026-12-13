import { test, expect } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

test('mobile drawer shows hand-drawn doodle nav icons', async ({ page }) => {
  await page.goto('/demo-app');
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
  const btn = page.getByRole('button', { name: 'Open menu' });
  await btn.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  for (const name of ['sun', 'calendar', 'map', 'library', 'pin', 'note', 'link', 'clock', 'habit']) {
    await expect(dialog.getByTestId(`doodle-icon-${name}`).first()).toBeVisible();
  }
  await expect(dialog.getByRole('button', { name: /^Library/ })).toBeVisible();
  await page.waitForTimeout(800);
  await page.screenshot({ path: process.env.NAV_SHOT ?? 'test-results/nav-drawer.png' });
});

test('drawer labels use the handwritten brand font', async ({ page }) => {
  await page.goto('/demo-app');
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
  const btn = page.getByRole('button', { name: 'Open menu' });
  await btn.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  const labels = dialog.getByTestId('nav-label');
  await expect(labels.first()).toBeVisible();
  const families = await labels.evaluateAll(els => els.map(el => getComputedStyle(el).fontFamily));
  expect(families.length).toBeGreaterThanOrEqual(7);
  for (const f of families) expect(f).toContain('LXGW WenKai TC');
  const brand = await dialog.getByTestId('drawer-wordmark').evaluate(el => getComputedStyle(el).fontFamily);
  expect(brand).toContain('Nanum Pen Script');
});
