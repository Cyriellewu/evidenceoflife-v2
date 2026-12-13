import { test, expect } from '@playwright/test';

// Starting a moment on today's page attaches where you are, named by a real
// name or, while that is unavailable, coordinates: never a placeholder.
test.use({
  viewport: { width: 390, height: 844 },
  permissions: ['geolocation'],
  geolocation: { latitude: 40.7, longitude: -74.0 },
});

test('typing a moment auto-detects the current position and shows a real name', async ({ page }) => {
  await page.goto('/demo-app');
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
  const recap = page.getByTestId('today-mode-recap');
  if ((await recap.getAttribute('aria-selected')) !== 'true') await recap.click();
  await page.getByPlaceholder('What happened?').fill('walk');
  const chip = page.locator('button:has-text("· here")').first();
  await expect(chip).toBeVisible({ timeout: 20_000 });
  await expect(chip).toContainText('· here');
  const text = (await chip.innerText()).replace('· here', '').trim();
  expect(text.length).toBeGreaterThan(0);
  expect(text).not.toMatch(/current location|当前位置/i);
});
