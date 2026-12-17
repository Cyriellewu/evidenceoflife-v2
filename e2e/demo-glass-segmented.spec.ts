import { test, expect, type Page } from '@playwright/test';

// Shared segmented control + photo lightbox backdrop close, on /demo-app at 390px.
test.use({ viewport: { width: 390, height: 844 } });

async function openDemo(page: Page) {
  await page.goto('/demo-app');
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
}

async function openProfile(page: Page) {
  await page.getByRole('button', { name: 'Open menu' }).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('dialog').getByRole('button', { name: 'Demo User' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

test('Settings theme control is an ink tablist and switches with a sliding thumb', async ({ page }) => {
  await openDemo(page);
  await openProfile(page);
  await page.getByRole('button', { name: 'Settings' }).click();
  const list = page.getByRole('tablist', { name: 'Theme' });
  await expect(list).toBeVisible();
  await expect(list).toHaveAttribute('data-variant', 'ink');
  await expect(list.getByRole('tab', { name: 'Auto' })).toHaveAttribute('aria-selected', 'true');
  const thumb = list.getByTestId('sliding-thumb');
  const before = await thumb.boundingBox();
  await list.getByRole('tab', { name: 'Dark' }).click();
  await expect(list.getByRole('tab', { name: 'Dark' })).toHaveAttribute('aria-selected', 'true');
  await expect(list.getByRole('tab', { name: 'Auto' })).toHaveAttribute('aria-selected', 'false');
  await expect.poll(async () => (await thumb.boundingBox())?.x).toBeGreaterThan((before?.x ?? 0) + 20);
});

test('Profile photo lightbox closes when the backdrop is tapped', async ({ page }) => {
  await openDemo(page);
  await openProfile(page);
  const firstPhoto = page.getByRole('button', { name: /^All \d+/ });
  await firstPhoto.click();
  await expect(page.getByTestId('photo-month').first().getByRole('heading')).toBeVisible();
  await page.getByTestId('photo-month').first().getByRole('button').first().click();
  const box = page.getByTestId('photo-lightbox');
  await expect(box).toBeVisible();
  await expect(box.getByRole('button', { name: 'Close' })).toBeVisible();
  await box.click({ position: { x: 6, y: 300 } });
  await expect(box).toHaveCount(0);
});
