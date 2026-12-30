import { test, expect, type Locator, type Page } from '@playwright/test';
import { expectNoOverlap, settle } from './support/layout';
import { goViaNav, openFromPlan, openNotesFromDay } from './support/phone';
import { openStress, STRESS, taskRow } from './support/stress';

// pm audit #3 / #4: the floating timer pill sat on the last rows of Notes and
// Upcoming, over the Calendar day sheet and over the composer "+" row, and cut
// its title to one line with "…". It now keeps its height free at the end of
// each page, steps aside while a sheet or the "+" row is open, and wraps.

// The stress day already has one timer running; follow the one this spec starts.
const pill = (page: Page) => page.locator('[data-floating-timer]:visible').filter({ hasText: STRESS.longZh.slice(0, 4) });
const anyPill = (page: Page) => page.locator('[data-floating-timer]:visible');

async function startTimer(page: Page) {
  await openStress(page);
  await taskRow(page, STRESS.longZh).getByTestId('task-timer-button').first().click();
  await expect(pill(page)).toHaveCount(1);
  await settle(pill(page));
}

/** Scroll every scroller on the page to its end, then the last of `rows` must sit clear of the pill. */
async function expectEndClearOfPill(page: Page, rows: Locator) {
  await page.evaluate(() => {
    for (const el of Array.from(document.querySelectorAll<HTMLElement>('main, main *'))) {
      const o = getComputedStyle(el).overflowY;
      if ((o === 'auto' || o === 'scroll') && el.scrollHeight > el.clientHeight) el.scrollTop = el.scrollHeight;
    }
  });
  await page.waitForTimeout(250);
  const last = rows.last();
  await expect(last).toBeVisible();
  await expectNoOverlap(pill(page), last);
  // Short demo lists end above the pill anyway, so also check the room is
  // reserved: some scroll area around the rows keeps the pill's height free.
  const room = await last.evaluate((el) => {
    const reserve = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--timer-pill-reserve')) || 0;
    let best = 0;
    for (let p: HTMLElement | null = el.parentElement; p; p = p.parentElement) {
      best = Math.max(best, parseFloat(getComputedStyle(p).paddingBottom) || 0);
      if (p.tagName === 'MAIN') break;
    }
    return { reserve, best };
  });
  expect(room.reserve, 'the running pill reserves room').toBeGreaterThan(0);
  expect(room.best, `bottom padding ${room.best}px < pill reserve ${room.reserve}px`).toBeGreaterThanOrEqual(room.reserve - 1);
}

test.describe('Timer pill never covers content @phone', () => {
  test('its title wraps to at most two lines, never one line + "…"', async ({ page }) => {
    await startTimer(page);
    // Two lines on screen at most (line-clamp keeps the rest out of view; the full title is the accessible name).
    const title = pill(page).getByTestId('floating-timer-title');
    const fit = await title.evaluate((el) => ({ h: el.clientHeight, line: parseFloat(getComputedStyle(el).lineHeight), pad: parseFloat(getComputedStyle(el).paddingTop) * 2 }));
    expect(fit.h, `pill title is ${fit.h}px tall, two lines are ${fit.line * 2 + fit.pad}px`).toBeLessThanOrEqual(fit.line * 2 + fit.pad + 1);
    expect(fit.h, 'the title wraps onto a second line instead of being cut').toBeGreaterThan(fit.line + fit.pad);
    await expect(pill(page)).toHaveAccessibleName(new RegExp(STRESS.longZh));
  });

  test('Upcoming keeps its last row clear of the running pill', async ({ page }) => {
    await startTimer(page);
    await openFromPlan(page, 'Upcoming');
    await settle(pill(page));
    await expectEndClearOfPill(page, page.locator('main').getByText(/^(Rent|Essay draft|Return library books)$/).filter({ visible: true }));
  });

  test('Notes keeps its last row clear of the running pill', async ({ page }) => {
    await startTimer(page);
    await openNotesFromDay(page);
    await settle(pill(page));
    await expectEndClearOfPill(page, page.locator('main').getByText(/Sunset walk by the river|Try the new ramen place|Finish the paperback on the shelf/).filter({ visible: true }));
  });

  test('the pill steps aside while the composer "+" row is open', async ({ page }) => {
    await startTimer(page);
    const plus = page.getByTestId('composer-plus').filter({ visible: true }).first();
    await plus.click();
    await expect(page.getByTestId('composer-options')).toBeVisible();
    await expect(anyPill(page)).toHaveCount(0);
    await plus.dispatchEvent('click');
    await expect(page.getByTestId('composer-options')).toHaveCount(0);
    await expect(pill(page)).toHaveCount(1);
  });

  // A draft that grows to several lines used to slide under the pill (it rested at a fixed
  // height that fits a one-line composer). The pill now rests above the composer's measured top.
  for (const where of ['Habits', 'Deadlines', 'Notes'] as const) {
    test(`a four-line draft on ${where} stays clear of the pill`, async ({ page }) => {
      await startTimer(page);
      if (where === 'Notes') await openNotesFromDay(page);
      else {
        await openFromPlan(page, 'Upcoming');
        if (where === 'Habits') await page.getByRole('tab', { name: 'Habits' }).click();
      }
      const composer = page.locator('main [data-testid="composer-box"]').filter({ visible: true }).last();
      await composer.locator('textarea').first().click();
      await page.keyboard.type('line one');
      for (const line of ['line two', 'line three', 'line four']) {
        await page.keyboard.press('Shift+Enter');
        await page.keyboard.type(line);
      }
      await expect(composer.locator('textarea').first()).toHaveValue('line one\nline two\nline three\nline four');
      await settle(pill(page));
      await expectNoOverlap(pill(page), composer);
    });
  }

  test('an empty Calendar day opens straight into the add form, and the pill steps aside for the sheet', async ({ page }) => {
    await startTimer(page);
    await goViaNav(page, 'Calendar');
    await expect(pill(page)).toHaveCount(1);
    const emptyCell = page.getByTestId('month-day-cell')
      .filter({ hasNot: page.getByTestId('month-day-bar') })
      .filter({ hasNot: page.getByTestId('month-day-stack') })
      .filter({ visible: true });
    await emptyCell.nth(10).click();
    const empty = page.getByTestId('month-day-empty');
    await expect(empty).toBeVisible();
    await empty.getByRole('button').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    // The page already said "Nothing here yet"; the sheet does not say it again.
    await expect(page.getByTestId('day-sheet-empty')).toHaveCount(0);
    await expect(page.getByRole('dialog').getByRole('textbox').first()).toBeVisible();
    await expect(anyPill(page)).toHaveCount(0);
  });
});
