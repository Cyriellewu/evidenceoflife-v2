import { test, expect, type CDPSession, type Page } from '@playwright/test';
import { expectNoHorizontalOverflow, expectNotClipped, expectTapTarget } from './support/layout';
import { goViaNav } from './support/phone';

// Calendar Month on a phone (375 / 390 / 430, plus 375 dark), on the backend-free demo:
// a photo wall of days, a day page below it, and a swipe that steps the day.
// The demo's moments live in April 2026 (Apr 8 has photos, Apr 6 and 9 have none).

async function openMonth(page: Page, query = '') {
  await page.goto(`/demo-app${query}`);
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
  await goViaNav(page, 'Calendar');
  await page.getByRole('tab', { name: 'Month', exact: true }).click();
  await expect(page.getByTestId('month-grid')).toBeVisible();
}

const cell = (page: Page, date: string) => page.locator(`[data-testid="month-day-cell"][data-date="${date}"]`);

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

test.describe('Calendar month @phone', () => {
  test.beforeEach(async ({ page }) => {
    await openMonth(page);
  });

  test('the wall shows a photo print, small doodles and quiet days; nothing overflows or is clipped; cells are tap-sized', async ({ page }) => {
    await expectNoHorizontalOverflow(page);
    await expect(cell(page, '2026-04-08')).toHaveAttribute('data-kind', 'photo');
    await expect(cell(page, '2026-04-08').getByTestId('month-day-photo')).toHaveCount(1);
    await expect(cell(page, '2026-04-09')).toHaveAttribute('data-kind', 'marks');
    await expect(cell(page, '2026-04-20')).toHaveAttribute('data-kind', 'empty');
    for (const d of ['2026-04-08', '2026-04-09', '2026-04-20', '2026-04-30']) {
      await expectNotClipped(cell(page, d));
      await expectTapTarget(cell(page, d), 44);
    }
  });

  test('tapping a day opens its day page below the wall', async ({ page }) => {
    await cell(page, '2026-04-07').click();
    const dayPage = page.getByTestId('month-day-page');
    await expect(dayPage).toHaveAttribute('data-date', '2026-04-07');
    await dayPage.scrollIntoViewIfNeeded();
    await expect(dayPage).toBeVisible();
    await expect(page.getByTestId('month-day-agenda')).toHaveCount(0);
    const [g, p] = [await page.getByTestId('month-grid').boundingBox(), await dayPage.boundingBox()];
    expect(p!.y, 'day page sits below the wall').toBeGreaterThanOrEqual(g!.y + g!.height - 1);
    await expectNoHorizontalOverflow(page);
  });

  test('day page entries are written like phone Recap: time and words above, prints across the column', async ({ page }) => {
    await cell(page, '2026-04-08').click();
    const dayPage = page.getByTestId('month-day-page');
    await expect(dayPage).toHaveAttribute('data-date', '2026-04-08');
    const pageBox = (await page.getByTestId('month-day-recap').boundingBox())!;
    const entries = dayPage.locator('[data-testid="recap-entry"][data-look="print"]');
    expect(await entries.count()).toBeGreaterThan(0);
    for (let i = 0; i < await entries.count(); i++) {
      const entry = entries.nth(i);
      const print = entry.getByTestId('recap-print');
      await entry.getByTestId('recap-words').scrollIntoViewIfNeeded();
      const words = (await entry.getByTestId('recap-words').boundingBox())!;
      const p = (await print.boundingBox())!;
      expect(words.y + words.height, 'the words end above the print').toBeLessThanOrEqual(p.y + 2);
      expect(p.width, 'the print spans the column').toBeGreaterThanOrEqual(pageBox.width * 0.95);
      // The whole time-and-words block opens the entry, so the target is never a thin line.
      expect(words.height).toBeGreaterThanOrEqual(44);
      const hit = await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('button'), [words.x + 8, words.y + 4]);
      expect(hit, 'the time line is part of the tap target').toBe(true);
    }
    await expectNoHorizontalOverflow(page);
  });

  test('a sideways swipe on the day page moves one day and the month stays; no day heading or arrows on a phone', async ({ page }) => {
    await cell(page, '2026-04-07').click();
    const dayPage = page.getByTestId('month-day-page');
    await dayPage.scrollIntoViewIfNeeded();
    // The grid already shows the picked day: no "‹ Tue, Apr 7 ›" heading over the page (owner, 2026-12-21).
    await expect(page.getByTestId('month-day-title')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Next day' })).toHaveCount(0);
    const scroller = (await page.getByTestId('month-day-scroller').boundingBox())!;
    const y = scroller.y + 40;
    const cdp = await page.context().newCDPSession(page);
    await swipe(cdp, [340, y], [100, y + 4]);
    await expect(dayPage).toHaveAttribute('data-date', '2026-04-08');
    await swipe(cdp, [100, y], [340, y + 4]);
    await expect(dayPage).toHaveAttribute('data-date', '2026-04-07');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('April 2026');
    await expect(cell(page, '2026-04-07')).toHaveAttribute('aria-pressed', 'true');
  });
});

// The stress fixture puts many photos on Apr 8: the day is a stack of at most
// three prints under its number (picked = a filled circle, `?calType=quiet`), the only number in the cell is the date, and
// nothing overflows the page or clips the cell at any phone width.
test.describe('Calendar month photo stack @phone', () => {
  test('many photos on one day: a stack of at most three prints, one number per cell, nothing overflows or is clipped', async ({ page }) => {
    await openMonth(page, '?fixture=stress');
    const c = cell(page, '2026-04-08');
    await expect(c).toHaveAttribute('data-kind', 'photo');
    await expect(c).toHaveText('8');
    const prints = await c.locator('img').count();
    expect(prints).toBeGreaterThanOrEqual(2);
    expect(prints).toBeLessThanOrEqual(3);
    await c.click();
    await expect(c).toHaveAttribute('aria-pressed', 'true');
    await expect(c.getByTestId('month-day-num')).toHaveClass(/rounded-full/);
    await expect(c.getByTestId('month-day-stack')).toBeVisible();
    await expectNoHorizontalOverflow(page);
    for (const d of ['2026-04-07', '2026-04-08', '2026-04-09', '2026-04-11']) {
      await expectNotClipped(cell(page, d));
      await expectTapTarget(cell(page, d), 44);
    }
  });
});
