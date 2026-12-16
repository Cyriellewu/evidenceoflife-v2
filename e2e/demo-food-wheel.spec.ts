import { test, expect } from '@playwright/test';

// "What to eat" on the backend-free /demo-app: pick a dish, stick it on Today, land on the Recap.
test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });

test('pick, Stick on today, then jump to Recap with the sticker on the page', async ({ page }) => {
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

  // No stop on the wheel: Stick on today jumps straight to today's Recap, with the sticker on the page.
  await expect(page.getByTestId('food-wheel')).toHaveCount(0);
  const entry = page.locator('[data-testid="recap-entry"][data-look="dish"]').filter({ visible: true });
  await expect(entry).toHaveCount(1);
  await expect(entry.getByTestId('recap-dish')).toBeVisible();
  await expect(entry.getByTestId('recap-words')).toContainText(name);
  // Big die-cut sticker (not the 38px chip), words beside it, no card or paper around either.
  const box = await entry.getByTestId('recap-dish').boundingBox();
  const vw = page.viewportSize()!.width;
  expect(box!.width).toBeGreaterThan(vw * 0.38);
  expect(box!.width).toBeLessThanOrEqual(181);
  expect(await entry.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
  expect(await entry.evaluate((el) => getComputedStyle(el).boxShadow)).toBe('none');
  await expect(page.getByText(name, { exact: true }).filter({ visible: true })).toHaveCount(1);
  // Tapping the sticker opens the one moment editor, which can delete it.
  await entry.getByTestId('recap-dish').click();
  await expect(page.getByTestId('moment-edit-text')).toBeVisible();
  await page.getByRole('button', { name: 'Delete' }).click();
  await expect(entry).toHaveCount(0);
});
