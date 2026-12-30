import { test, expect, type Page } from '@playwright/test';
import { goViaNav } from './support/phone';

// Settings tab words + photo lightbox backdrop close, on /demo-app at 390px.
test.use({ viewport: { width: 390, height: 844 } });

async function openDemo(page: Page) {
  await page.goto('/demo-app');
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
}

async function openProfile(page: Page) {
  await goViaNav(page, 'Me');
}

test('Settings theme control is the slashed words (owner, 2026-12-30): a 44px tablist with no underline', async ({ page }) => {
  await openDemo(page);
  await openProfile(page);
  await page.getByRole('button', { name: 'Settings' }).click();
  const list = page.getByRole('tablist', { name: 'Theme' });
  await expect(list).toBeVisible();
  await expect(list).toHaveText('Auto/Light/Dark');
  await expect(list.getByTestId('sliding-ink')).toHaveCount(0);
  await expect(list.getByTestId('sliding-thumb')).toHaveCount(0);
  await expect(list.getByRole('tab', { name: 'Auto' })).toHaveAttribute('aria-selected', 'true');
  for (const tab of await list.getByRole('tab').all()) expect((await tab.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await list.getByRole('tab', { name: 'Dark' }).click();
  await expect(list.getByRole('tab', { name: 'Dark' })).toHaveAttribute('aria-selected', 'true');
  await expect(list.getByRole('tab', { name: 'Auto' })).toHaveAttribute('aria-selected', 'false');
  await list.getByRole('tab', { name: 'Dark' }).press('ArrowLeft');
  await expect(list.getByRole('tab', { name: 'Light' })).toHaveAttribute('aria-selected', 'true');
  await expect(list.getByRole('tab', { name: 'Light' })).toBeFocused();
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
