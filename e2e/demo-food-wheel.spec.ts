import { test, expect } from '@playwright/test';
import { switchToRecap } from './support/phone';

// "What to eat" on the backend-free /demo-app: pick a dish, stick it on Today.
test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });

test('pick, Stick on today, then see the meal on Today', async ({ page }) => {
  await page.goto('/demo-app');
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });

  // The menu button is hidden on phones; keyboard focus still reaches it.
  await page.getByRole('button', { name: 'Open menu' }).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('dialog').getByRole('button', { name: /^What to eat/ }).click();

  await expect(page.getByTestId('food-wheel')).toBeVisible();
  await page.getByRole('button', { name: 'Pick for me', exact: true }).click();
  const name = ((await page.getByTestId('food-wheel-result-name').textContent()) ?? '').trim();
  expect(name).not.toBe('');

  // The primary action is the sticker; planning on the timeline is a quiet secondary link.
  await expect(page.getByTestId('food-wheel-eat')).toContainText("Or plan it on today’s timeline");
  await page.getByTestId('food-wheel-stick').dblclick(); // a double tap must still make one entry
  await expect(page.getByTestId('food-wheel-stuck')).toContainText('Stuck on today');

  await page.getByTestId('food-wheel-stuck').getByRole('button', { name: 'View in Today' }).click();
  await expect(page.getByTestId('food-wheel')).toHaveCount(0);
  // Today opens on Tasks; the stuck moment is a journal entry, so it lands in Recap.
  await switchToRecap(page);
  await expect(page.getByText(name, { exact: true }).filter({ visible: true })).toHaveCount(1);
});
