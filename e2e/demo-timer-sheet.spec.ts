import { test, expect, type Locator, type Page } from '@playwright/test';
import { pickTodayPane } from './support/phone';

// The phone focus timer on /demo-app: starting covers nothing, the pill opens
// the focus card (big ring, no backdrop), and Finish + Done ends the session
// with the task done; dragging the bar below 100% keeps it open. The Finish on
// the pill goes straight to the finish step. `?timer=page` keeps the journal page and round
// bubble (design B) to compare. An edited end time is what gets saved, and
// every control stays on a small phone screen with a long title. The desktop
// sheet and pill are covered by focus-timer-core-layout.test.tsx.

test.use({ viewport: { width: 390, height: 844 } });

const bubbles = (page: Page) => page.locator('[data-floating-timer]:visible');

async function openDemo(page: Page, query = '') {
  await page.goto(`/demo-app${query}`);
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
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

test('start covers nothing; the pill opens the focus card, Finish + Done completes the task', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 3, 8, 10, 0, 0) });
  await openDemo(page);
  await pickTodayPane(page, 'Tasks');
  await page.getByTestId('task-timer-button').last().click();
  await expect(page.getByTestId('focus-panel')).toHaveCount(0);
  await expect(bubbles(page)).toHaveCount(1);
  await page.clock.fastForward('12:00');
  await expect(bubbles(page).first()).toContainText('12m');
  await expect(bubbles(page).first()).not.toHaveAttribute('data-bubble');

  await bubbles(page).first().click();
  const panel = page.getByTestId('focus-panel');
  await expect(panel).toHaveAttribute('data-layout', 'b');
  // A card over the page, not a full-screen page; the ring is the hero.
  expect((await panel.boundingBox())!.height).toBeLessThan(844 * 0.6);
  expect((await page.getByTestId('focus-ring').boundingBox())!.width).toBeGreaterThanOrEqual(170);
  await page.getByTestId('focus-finish').click();
  await expect(page.getByRole('slider', { name: 'Progress' })).toHaveAttribute('aria-valuenow', '100');
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.getByTestId('focus-panel')).toHaveCount(0);
  await expect(bubbles(page)).toHaveCount(0);
  await expect(page.getByText('Completed "Draft project notes"', { exact: true })).toBeVisible();
});

test('?timer=page: the round bubble opens the journal page, Finish + Done ends the session', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 3, 8, 10, 0, 0) });
  await openDemo(page, '?timer=page');
  await pickTodayPane(page, 'Tasks');
  await page.getByTestId('task-timer-button').last().click();
  await expect(page.getByTestId('focus-panel')).toHaveCount(0);
  await expect(bubbles(page)).toHaveCount(1);
  await page.clock.fastForward('12:00');
  await expect(bubbles(page).first()).toContainText('12m');
  await expect(bubbles(page).first()).toHaveAttribute('data-bubble', 'journal');

  await bubbles(page).first().click();
  const panel = page.getByTestId('focus-panel');
  await expect(panel).toHaveAttribute('data-layout', 'journal');
  // Pause and Finish read as buttons: pencilled outlines, at least 48px to tap.
  for (const name of ['Pause', 'Finish']) {
    const b = panel.getByRole('button', { name, exact: true });
    await expect(b.locator('[data-handdrawn="sketch"]')).toHaveCount(1);
    expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  }
  await page.getByTestId('focus-finish').click();
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.getByTestId('focus-panel')).toHaveCount(0);
  await expect(bubbles(page)).toHaveCount(0);
  await expect(page.getByText('Completed "Draft project notes"', { exact: true })).toBeVisible();
});

test('the Finish on the pill ends in two taps; below 100% the session is saved and the task stays open', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 3, 8, 10, 0, 0) });
  await openDemo(page);
  await pickTodayPane(page, 'Tasks');
  await page.getByTestId('task-timer-button').last().click();
  await page.clock.fastForward('12:00');
  const finish = page.getByTestId('floating-timer-finish').filter({ visible: true });
  await expect(finish).toHaveAccessibleName('Finish');
  expect((await finish.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await finish.click();
  // Straight to the finish step, not the running card.
  await expect(page.getByTestId('focus-finish-step')).toBeVisible();
  await expect(page.getByTestId('focus-clock')).toHaveCount(0);
  const bar = page.getByRole('slider', { name: 'Progress' });
  await bar.focus();
  for (let i = 0; i < 8; i++) await bar.press('ArrowLeft');
  await page.getByRole('button', { name: 'Save 60%', exact: true }).click();
  await expect(bubbles(page)).toHaveCount(0);
  await expect(page.getByText('Saved 12 min')).toBeVisible();
  // Still open, now at 60%.
  await expect(page.getByTestId('task-timer-button').last()).toBeVisible();
  await expect(page.getByText('Completed "Draft project notes"', { exact: true })).toHaveCount(0);
});

test('an end time edited in the finish step is what gets saved', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 3, 8, 10, 0, 0) });
  await openDemo(page);
  await pickTodayPane(page, 'Tasks');
  await page.getByTestId('task-timer-button').last().click();
  await page.clock.fastForward('01:30:00');
  await page.waitForTimeout(1200);
  await bubbles(page).first().click();
  await expect(page.getByTestId('focus-panel')).toBeVisible();
  await page.getByRole('button', { name: 'Finish', exact: true }).click();
  await page.getByLabel('End time').fill('10:40');
  // Keep the task open here (bar below 100%) so the session row is checked.
  const bar = page.getByRole('slider', { name: 'Progress' });
  await bar.focus();
  await bar.press('ArrowLeft');
  await page.getByRole('button', { name: 'Save 95%', exact: true }).click();
  await pickTodayPane(page, 'Recap');
  const row = page.locator('li, div').filter({ hasText: /^10:00(\s*saved)?\s*Draft project notes/ }).last();
  await expect(row).toBeVisible();
  await expect(row.getByText(/^(39|40)m$/)).toBeVisible();
  await expect(page.getByText('1h 30m', { exact: true })).toHaveCount(0);
});

test.describe('focus card and journal page stay on screen (360x740)', () => {
  test.use({ viewport: { width: 360, height: 740 } });

  for (const query of ['', '?timer=page']) test(`long title${query ? ` (${query})` : ''}: running view and finish step fit the viewport`, async ({ page }) => {
    const title = '准备季度规划评审材料并同步给整个领导团队以及所有相关的合作伙伴负责人';
    await openDemo(page, query);
    await pickTodayPane(page, 'Tasks');
    const composer = page.getByPlaceholder(/Add a task/i).first();
    await composer.fill(title);
    await composer.press('Enter');
    await expect(page.getByText(title).first()).toBeVisible();
    await page.getByTestId('task-timer-button').last().click();
    await bubbles(page).first().click();
    const panel = page.getByTestId('focus-panel');
    await expect(panel).toBeVisible();
    const heading = panel.getByRole('heading', { level: 2 });
    await expectInViewport(page, heading, 'title');
    expect(await heading.evaluate(el => el.scrollHeight <= el.clientHeight + 1)).toBe(true);
    await expectInViewport(page, page.getByTestId('focus-clock'), 'clock');
    await expectInViewport(page, page.getByRole('button', { name: 'Minimize' }), 'minimize');
    await expectInViewport(page, page.getByRole('button', { name: 'Pause' }), 'pause');
    await expectInViewport(page, page.getByRole('button', { name: 'Finish', exact: true }), 'finish');
    await page.getByRole('button', { name: 'Finish', exact: true }).click();
    await expectInViewport(page, page.getByRole('slider', { name: 'Progress' }), 'progress');
    await expectInViewport(page, page.getByRole('button', { name: 'Done', exact: true }), 'done');
    await expectInViewport(page, page.getByRole('button', { name: "Don't save" }), "don't save");
    await expectInViewport(page, page.getByRole('button', { name: 'Keep going' }), 'keep going');
    await expectInViewport(page, page.getByLabel('Start time'), 'start input');
    await expectInViewport(page, page.getByLabel('End time'), 'end input');
    await page.getByLabel('End time').fill('10:00');
    await expectInViewport(page, page.getByRole('button', { name: 'Now', exact: true }), 'now');
  });
});
