import { test, expect } from '@playwright/test';
import { openFoodFromRecap } from './support/phone';

// "What to eat" on the backend-free /demo-app: a card opened from the Recap. Draw lots, stick the dish on Today.
test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });

test('opens over the Recap, Esc and a tap outside come back, then draw a small note, Stick on today and the sticker is on the page', async ({ page }) => {
  await page.goto('/demo-app');
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });

  await openFoodFromRecap(page);
  const card = page.getByTestId('food-draw-card');
  await expect(card.getByTestId('food-cup')).toBeVisible();
  // No heading written across the card and no close cross: a tap outside closes it.
  await expect(card.getByText('What to eat today')).toHaveClass(/sr-only/);
  await expect(card.getByRole('button', { name: 'Close' })).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: 'What to eat today' })).toBeVisible();

  // The way back: Esc closes the card and the Recap is still there underneath.
  await page.keyboard.press('Escape');
  await expect(card).toHaveCount(0);
  await expect(page.getByTestId('recap-food-entry')).toBeVisible();

  // A tap on the dimmed page above the card closes it too.
  await page.getByTestId('recap-food-entry').click();
  await expect(card).toBeVisible();
  await page.mouse.click(195, 40);
  await expect(card).toHaveCount(0);

  await page.getByTestId('recap-food-entry').click();
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: 'Draw a stick' }).click();
  const name = ((await page.getByTestId('food-wheel-result-name').textContent()) ?? '').trim();
  expect(name).not.toBe('');
  // The pick is a small sticky note with only the name; the cup gives way to it.
  const note = card.getByTestId('food-wheel-result-sticker');
  await expect(note).toHaveText(name);
  await expect(card.getByTestId('food-cup')).toHaveCount(0);
  const noteBox = (await note.boundingBox())!;
  expect(noteBox.width).toBeLessThan(page.viewportSize()!.width * 0.7);
  // One action by the note; Draw again is a quiet foot link; no timeline-plan link (owner: too many buttons).
  await expect(card.getByTestId('food-wheel-actions').getByRole('button')).toHaveText(['Stick on today']);
  await expect(card.getByTestId('food-wheel-again')).toHaveText('Draw again');
  await expect(page.getByTestId('food-wheel-eat')).toHaveCount(0);
  await page.getByTestId('food-wheel-stick').dblclick(); // a double tap must still make one entry

  // Stick on today closes the card onto today's Recap, with the sticker on the page.
  await expect(card).toHaveCount(0);
  const entry = page.locator('[data-testid="recap-entry"][data-look="dish"]').filter({ visible: true });
  await expect(entry).toHaveCount(1);
  await expect(entry.getByTestId('recap-dish')).toBeVisible();
  await expect(entry.getByTestId('recap-words')).toContainText(name);
  // Sticker-sized die-cut dish (bigger than the 38px chip, at most 120px), words beside it, no card or paper around either.
  const box = await entry.getByTestId('recap-dish').boundingBox();
  const vw = page.viewportSize()!.width;
  expect(box!.width).toBeGreaterThan(vw * 0.25);
  expect(box!.width).toBeLessThanOrEqual(121);
  expect(await entry.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
  expect(await entry.evaluate((el) => getComputedStyle(el).boxShadow)).toBe('none');
  await expect(page.getByText(name, { exact: true }).filter({ visible: true })).toHaveCount(1);
  // Tapping the sticker opens the one moment editor, which can delete it.
  await entry.getByTestId('recap-dish').click();
  await expect(page.getByTestId('moment-edit-text')).toBeVisible();
  await page.getByRole('button', { name: 'Delete' }).click();
  await expect(entry).toHaveCount(0);
});
