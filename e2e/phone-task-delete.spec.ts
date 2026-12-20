import { test, expect, type Page } from '@playwright/test';
import { openStress, STRESS, taskTitle } from './support/stress';

// Owner report: on a phone a task could not be deleted. A swipe left on the row
// reveals a Delete button and only a tap on it deletes (with Undo; owner: a swipe
// alone must not delete); a long press opens the task menu and never turns on
// "repeat daily". Real touches go through CDP Input.dispatchTouchEvent.

async function touch(page: Page, points: { x: number; y: number }[], holdMs = 0) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', p?: { x: number; y: number }) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y }] : [] });
  await send('touchStart', points[0]);
  if (holdMs) await page.waitForTimeout(holdMs);
  for (const p of points.slice(1)) {
    await send('touchMove', p);
    await page.waitForTimeout(16);
  }
  await send('touchEnd');
  await cdp.detach();
}

test.describe('Plan Tasks delete on phone @phone', () => {
  test('swipe left reveals Delete; tapping it deletes the task, and Undo brings it back', async ({ page }) => {
    await openStress(page);
    const title = taskTitle(page, STRESS.walk);
    // Centre the row: at the bottom edge the floating running-timer pill covers it.
    await title.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    const box = (await title.boundingBox())!;
    const y = box.y + box.height / 2;
    const x0 = Math.min(box.x + box.width + 40, page.viewportSize()!.width - 60);
    await touch(page, Array.from({ length: 9 }, (_, i) => ({ x: x0 - i * 22, y })));
    // The swipe alone keeps the task; it only opens the row.
    await page.waitForTimeout(300);
    await expect(title).toBeVisible();
    const del = page.locator('[data-swipe-open="true"]').getByTestId('swipe-delete');
    await expect(del).toBeVisible();
    await del.tap();
    await expect(title).toHaveCount(0);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(taskTitle(page, STRESS.walk)).toBeVisible();
  });

  test('a long press opens the task menu with Delete and leaves repeat alone', async ({ page }) => {
    await openStress(page);
    const title = taskTitle(page, STRESS.walk);
    // Centre the row: at the bottom edge the floating running-timer pill covers it.
    await title.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    const box = (await title.boundingBox())!;
    const p = { x: box.x + Math.min(20, box.width / 2), y: box.y + box.height / 2 };
    await touch(page, [p], 1000);
    const del = page.getByRole('menuitem', { name: 'Delete task' });
    await expect(del).toBeVisible();
    await expect(page.getByText(/Set to repeat daily/)).toHaveCount(0);
    await expect(page.getByRole('menuitem', { name: 'Repeat daily' })).toBeVisible();
    await del.click();
    await expect(title).toHaveCount(0);
  });
});
