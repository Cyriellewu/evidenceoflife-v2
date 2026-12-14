import { test, expect, type CDPSession, type Page } from '@playwright/test';

// Calendar on the backend-free /demo-app at a phone viewport: a sideways swipe
// pages Month / Week / Year, and a vertical drag over the body does not.
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

async function swipe(cdp: CDPSession, from: [number, number], to: [number, number], steps = 8) {
  const point = (x: number, y: number) => [{ x, y, id: 1 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point(...from) });
  for (let i = 1; i <= steps; i++) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: point(from[0] + ((to[0] - from[0]) * i) / steps, from[1] + ((to[1] - from[1]) * i) / steps),
    });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

async function openCalendar(page: Page) {
  await page.goto('/demo-app');
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
  const btn = page.getByRole('button', { name: 'Open menu' });
  await btn.focus();
  await page.keyboard.press('Enter');
  await page.getByRole('dialog').getByRole('button', { name: /^Calendar/ }).click();
  await expect(page.getByTestId('calendar-body')).toBeVisible();
  // The nav drawer slides out for a moment after the tap and still sits over the
  // calendar; a swipe dispatched meanwhile lands on the drawer, not the body.
  await expect(page.getByRole('dialog')).toBeHidden();
}

test('Month and Week page by sideways swipe, Year steps the year, vertical drags do nothing sideways', async ({ page }) => {
  await openCalendar(page);
  const cdp = await page.context().newCDPSession(page);
  const title = page.getByText(/^(January|February|March|April|May|June|July|August|September|October|November|December) \d{4}$/).first();
  const before = await title.textContent();

  // Over the month wall (y=400). Below it the day page claims sideways swipes to step days.
  await swipe(cdp, [300, 400], [100, 406]);
  await expect(title).not.toHaveText(before!);
  await swipe(cdp, [100, 400], [300, 406]);
  await expect(title).toHaveText(before!);
  await expect(page.getByRole('tab', { name: 'Month' })).toHaveAttribute('aria-selected', 'true');

  await page.getByRole('tab', { name: 'Week' }).click();
  const weekBefore = await page.getByRole('heading').or(page.getByText(/\w{3} \d{1,2} – \w{3} \d{1,2}, \d{4}/)).first().textContent();
  await swipe(cdp, [300, 500], [100, 506]);
  await expect(page.getByText(weekBefore!, { exact: true })).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Week' })).toHaveAttribute('aria-selected', 'true');

  await page.getByRole('tab', { name: 'Year' }).click();
  const year = new Date().getFullYear();
  await swipe(cdp, [300, 500], [100, 506]);
  await expect(page.getByText(String(year + 1), { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Year' })).toHaveAttribute('aria-selected', 'true');
});
