import { test, expect, type Page } from '@playwright/test';
import { goViaNav } from './support/phone';

// Notes checklist on /demo-app: doodle tick, swipe left then tap Delete.
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

async function openNotes(page: Page) {
  await page.goto('/demo-app');
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
  await goViaNav(page, 'Notes');
  await expect(page.getByRole('button', { name: 'New category' })).toBeVisible();
}

test('ticks a checklist item, swipes another left and taps Delete to remove it', async ({ page }) => {
  await openNotes(page);
  const title = page.getByRole('textbox', { name: /^New note in/ });
  await title.fill('Packing');
  await page.getByRole('button', { name: /^New note in/ }).click();
  await expect(page.getByRole('button', { name: 'Packing', exact: true })).toBeVisible();
  const add = page.getByPlaceholder(/add/i).first();
  for (const text of ['Passport', 'Charger']) {
    await add.fill(text);
    await add.press('Enter');
  }

  await page.getByRole('button', { name: 'Toggle item' }).first().click();
  await expect(page.locator('[data-testid="doodle-checkbox"][data-checked="true"]')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Delete item' })).toHaveCount(0);

  const row = page.getByRole('button', { name: 'Charger', exact: true });
  const box = (await row.boundingBox())!;
  const y = box.y + box.height / 2;
  const x = box.x + box.width - 8;
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: string, px: number) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: px, y }] });
  await touch('touchStart', x);
  for (let i = 1; i <= 8; i++) await touch('touchMove', x - i * 25);
  await touch('touchEnd', x - 200);

  // The swipe only opens the row; the item goes when Delete is tapped.
  await expect(page.getByRole('button', { name: 'Charger', exact: true })).toBeVisible();
  await page.locator('[data-swipe-open="true"]').getByTestId('swipe-delete').tap();
  await expect(page.getByRole('button', { name: 'Charger', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Passport', exact: true })).toBeVisible();
  await page.screenshot({ path: '/tmp/claude-0/s/842031461968/scratchpad/claude-notes-checklist-swipe-after.png' });
});
