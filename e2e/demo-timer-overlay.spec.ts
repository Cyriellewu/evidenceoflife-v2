import { test, expect, type Locator, type Page } from '@playwright/test';

// Classic focus timer overlay (?timerLayout=c) on /demo-app: an edited end time
// is what gets saved, and every key control stays fully on screen in a short
// window with long titles. `?timerLayout` is desktop-only (a phone always runs
// the small sheet, demo-timer-sheet.spec.ts), so this runs on desktop widths.

const EN_TITLE = 'Prepare the quarterly planning review deck for the whole leadership team';
const ZH_TITLE = '准备季度规划评审材料并同步给整个领导团队以及所有相关的合作伙伴负责人';

async function openDemo(page: Page) {
  await page.goto('/demo-app?timerLayout=c');
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
}

// Desktop Day: Plan (tasks + timeline) or Recap, picked from the header toggle.
async function pickTodayPane(page: Page, name: 'Tasks' | 'Recap') {
  await page.getByTestId(name === 'Recap' ? 'today-mode-toggle-recap' : 'today-mode-toggle-plan').click();
}

async function startTimerOnLastTask(page: Page) {
  await pickTodayPane(page, 'Tasks');
  await page.getByTestId('task-timer-button').last().click();
  await expect(page.getByTestId('focus-ring')).toBeVisible();
}

// Upcoming is no nav row: it is the entry at the top of Plan on Day. From Day the
// entry is tapped directly; from anywhere else the rail goes to Day first.
async function goTo(page: Page, name: string) {
  const entry = page.getByTestId('plan-shortcuts').getByRole('button', { name: 'Upcoming' });
  if (name === 'Upcoming' && await entry.isVisible()) { await entry.click(); return; }
  const sticky = page.getByTestId('day-sticky-note');
  if (name === 'Notes' && await sticky.count()) { await sticky.click(); return; }
  // Upcoming and Notes have no rail row: both open from Day (Notes from its sticky note).
  const fromDay = name === 'Upcoming' || name === 'Notes';
  await page.getByRole('complementary').getByRole('button', { name: fromDay ? 'Day' : name, exact: true }).click();
  if (name === 'Upcoming') await entry.click();
  if (name === 'Notes') await page.getByTestId('day-sticky-note').click();
}

async function expectInViewport(page: Page, loc: Locator, label: string) {
  const vp = page.viewportSize()!;
  await expect(loc, label).toBeVisible();
  const box = (await loc.boundingBox())!;
  expect(box.x, `${label} left`).toBeGreaterThanOrEqual(-0.5);
  expect(box.y, `${label} top`).toBeGreaterThanOrEqual(-0.5);
  expect(box.x + box.width, `${label} right`).toBeLessThanOrEqual(vp.width + 0.5);
  expect(box.y + box.height, `${label} bottom`).toBeLessThanOrEqual(vp.height + 0.5);
}

test.describe('end time edit (1280x800)', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  async function startForgotten(page: Page) {
    // The demo shows 8 April 2026; start the clock there so the session lands on the viewed day.
    await page.clock.install({ time: new Date(2026, 3, 8, 10, 0, 0) });
    await openDemo(page);
    await startTimerOnLastTask(page);
    await page.clock.fastForward('01:30:00');
    await page.waitForTimeout(1200);
  }

  async function expectSavedSessionShort(page: Page) {
    await pickTodayPane(page, 'Recap');
    const row = page.locator('li, div').filter({ hasText: /^10:00(\s*saved)?\s*Draft project notes/ }).last();
    await expect(row).toBeVisible();
    // ended at 10:40, not at "now" (11:30 = 1h 30m)
    await expect(row.getByText(/^(39|40)m$/)).toBeVisible();
    await expect(page.getByText('1h 30m', { exact: true })).toHaveCount(0);
  }

  test('editing the end inside the stop panel saves that end', async ({ page }) => {
    await startForgotten(page);
    await page.getByTitle('Stop').click();
    await page.getByText('Edit', { exact: true }).click();
    await page.getByLabel('End time').fill('10:40');
    await page.getByRole('button', { name: /Record|Complete/ }).last().click();
    await expectSavedSessionShort(page);
  });

  test('an end typed on the clock face survives minimising and is saved', async ({ page }) => {
    await startForgotten(page);
    await page.getByText(/Ends at/).click();
    await page.locator('input[type="time"]').fill('10:40');
    await page.mouse.click(20, 780); // click outside: minimise
    await expect(page.getByTestId('focus-ring')).toHaveCount(0);
    await page.locator('[data-floating-timer]:visible').first().click();
    await page.getByTitle('Stop').click();
    await expect(page.getByLabel('End time')).toHaveValue('10:40');
    await page.getByRole('button', { name: /Record|Complete/ }).last().click();
    await expectSavedSessionShort(page);
  });
});

test.describe('overlay stays on screen (1024x640)', () => {
  test.use({ viewport: { width: 1024, height: 640 } });

  for (const [name, title] of [['en', EN_TITLE], ['zh', ZH_TITLE]] as const) {
    test(`long ${name} title: timer and stop panel fit the viewport`, async ({ page }) => {
      await openDemo(page);
      await pickTodayPane(page, 'Tasks');
      const composer = page.getByPlaceholder(/Add a task/i).first();
      await composer.fill(title);
      await composer.press('Enter');
      await expect(page.getByText(title).first()).toBeVisible();
      await page.getByTestId('task-timer-button').last().click();
      await expect(page.getByTestId('focus-ring')).toBeVisible();

      const heading = page.getByRole('heading', { level: 2 }).filter({ hasText: title.slice(0, 8) });
      await expectInViewport(page, heading, 'title');
      // the whole title is shown (no silent clamp)
      expect(await heading.evaluate(el => el.scrollHeight <= el.clientHeight + 1)).toBe(true);
      await expectInViewport(page, page.getByTestId('focus-ring-progress').locator('xpath=ancestor::*[local-name()="svg"][1]'), 'ring');
      await expectInViewport(page, page.getByText(/^\d\d:\d\d:\d\d$/).first(), 'clock');
      await expectInViewport(page, page.getByTestId('focus-ring-caption'), 'ring caption');
      await expectInViewport(page, page.getByRole('button', { name: 'Minimize' }), 'minimize');
      await expectInViewport(page, page.getByRole('button', { name: 'Pause' }), 'pause');
      await expectInViewport(page, page.getByTitle('Stop'), 'stop');
      await expectInViewport(page, page.getByRole('button', { name: 'Cancel' }), 'cancel');
      // tree, clock and caption all sit inside the ring box
      const ringBox = (await page.getByTestId('focus-ring').boundingBox())!;
      expect(ringBox.width).toBeGreaterThanOrEqual(207);
      for (const id of ['focus-ring-caption']) {
        const b = (await page.getByTestId(id).boundingBox())!;
        expect(b.x).toBeGreaterThanOrEqual(ringBox.x);
        expect(b.x + b.width).toBeLessThanOrEqual(ringBox.x + ringBox.width);
      }

      await page.getByTitle('Stop').click();
      await expectInViewport(page, page.getByText('Back to timer'), 'back');
      await expectInViewport(page, page.getByTestId('stop-end-row'), 'end row');
      await expectInViewport(page, page.getByRole('slider'), 'slider');
      await expectInViewport(page, page.getByRole('button', { name: /Complete|完成/ }).last(), 'complete');
      await page.getByText('Edit', { exact: true }).click();
      await expectInViewport(page, page.getByLabel('End time'), 'end input');
      await expectInViewport(page, page.getByRole('button', { name: 'Now', exact: true }), 'now');
    });
  }

  test('a task with progress and prior time fits on every page the chip opens it from', async ({ page }) => {
    // Upcoming and Notes both open from Day, so each route starts there with the timer running.
    for (const route of [['Upcoming', 'Calendar', 'Map'], ['Notes']]) {
      await openDemo(page);
      await startTimerOnLastTask(page);
      await page.mouse.click(20, 620);
      for (const name of route) {
        await goTo(page, name);
        await page.locator('[data-floating-timer]:visible').first().click();
        await expect(page.getByTestId('focus-ring'), name).toBeVisible();
        await expectInViewport(page, page.getByTestId('focus-ring-caption'), `${name} caption`);
        await expectInViewport(page, page.getByTestId('focus-task-line'), `${name} task line`);
        await expectInViewport(page, page.getByTitle('Stop'), `${name} stop`);
        await page.getByRole('button', { name: 'Minimize' }).click();
        await expect(page.getByTestId('focus-ring')).toHaveCount(0);
      }
    }
  });
});
