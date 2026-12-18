import { test, expect, type Page } from '@playwright/test';
import { openFromPlan } from './support/phone';

// Habits on the backend-free /demo-app (390x844): check in, undo, details card,
// and long names using the whole tile width.
test.use({ viewport: { width: 390, height: 844 } });

async function openHabits(page: Page) {
  await page.goto('/demo-app');
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
  // Upcoming is the entry at the top of Plan on Day, not a nav row.
  await openFromPlan(page, 'Upcoming');
  await page.getByRole('tab', { name: 'Habits' }).click();
}

async function addHabit(page: Page, title: string) {
  const field = page.getByPlaceholder('New habit…');
  await field.fill(title);
  await field.press('Enter');
  await expect(page.getByRole('button', { name: `Check in: ${title}` })).toBeVisible();
}

test.describe('habits (demo, 390x844)', () => {
  test('checks in, undoes, and opens the details card', async ({ page }) => {
    await openHabits(page);
    await addHabit(page, 'neetcode');

    await page.getByRole('button', { name: 'Check in: neetcode' }).click();
    await expect(page.getByRole('button', { name: 'Undo check-in: neetcode' })).toBeVisible();

    await page.getByRole('button', { name: 'Undo check-in: neetcode' }).click();
    await expect(page.getByRole('button', { name: 'Check in: neetcode' })).toBeVisible();

    await page.getByTestId('habit-tile').click({ position: { x: 20, y: 60 } });
    const card = page.getByRole('dialog');
    await expect(card.getByRole('button', { name: 'Edit details' })).toBeVisible();
    await expect(card.getByRole('button', { name: 'Delete habit' })).toBeVisible();
    await card.getByRole('button', { name: 'Delete habit' }).click();
    await expect(page.getByRole('alertdialog')).toBeVisible();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByTestId('habit-tile')).toHaveCount(1);
  });

  test('a long habit name uses the tile width instead of ellipsizing early', async ({ page }) => {
    await openHabits(page);
    await addHabit(page, 'anthropic');
    const name = page.getByTestId('habit-name');
    const tile = page.getByTestId('habit-tile');
    const nameBox = (await name.boundingBox())!;
    const tileBox = (await tile.boundingBox())!;
    // Name spans (nearly) the whole inner width of the tile.
    expect(nameBox.width).toBeGreaterThan(tileBox.width - 40);
    // The 9-letter word is fully rendered, not clipped.
    expect(await name.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    expect(nameBox.height).toBeLessThan(40); // one line
  });
});
