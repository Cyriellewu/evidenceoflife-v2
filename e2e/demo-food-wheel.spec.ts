import { test, expect } from '@playwright/test';

// "What to eat" on the backend-free /demo-app: spin, put the result on Today.
test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });

test('spin, Eat this today, then see the meal on Today', async ({ page }) => {
  await page.goto('/demo-app');
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });

  // The menu button is hidden on phones; keyboard focus still reaches it.
  await page.getByRole('button', { name: 'Open menu' }).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('dialog').getByRole('button', { name: /^What to eat/ }).click();

  await expect(page.getByTestId('food-wheel')).toBeVisible();
  await page.getByRole('button', { name: 'Spin', exact: true }).click();
  const name = ((await page.getByTestId('food-wheel-result-name').textContent()) ?? '').trim();
  expect(name).not.toBe('');

  const eat = page.getByRole('button', { name: /Eat this today/ });
  await eat.dblclick(); // a double tap must still make one entry
  await expect(page.getByTestId('food-wheel-added')).toContainText('On Today at');

  await page.getByLabel(/Notifications/).getByRole('button', { name: 'View in Today' }).click();
  await expect(page.getByTestId('food-wheel')).toHaveCount(0);
  await expect(page.getByText(name, { exact: true }).filter({ visible: true })).toHaveCount(1);
});
