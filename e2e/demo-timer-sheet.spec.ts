import { test, expect, type Locator, type Page } from '@playwright/test';
import { pickTodayPane } from './support/phone';

// The default focus timer (sheet layout) on /demo-app: starting covers nothing,
// the pill expands in place, and stop + save (with an optional one line) is two
// taps. An edited end time is what gets saved, and every control stays on a
// small phone screen with a long title.

test.use({ viewport: { width: 390, height: 844 } });

const pills = (page: Page) => page.locator('[data-floating-timer]:visible');

async function openDemo(page: Page) {
  await page.goto('/demo-app');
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

test('start covers nothing; the pill Finish + Save ends the session in two taps', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 3, 8, 10, 0, 0) });
  await openDemo(page);
  await pickTodayPane(page, 'Tasks');
  await page.getByTestId('task-timer-button').last().click();
  await expect(page.getByTestId('focus-panel')).toHaveCount(0);
  await expect(pills(page)).toHaveCount(1);
  await page.clock.fastForward('12:00');
  await expect(pills(page).first()).toContainText('12m');

  await page.getByTestId('floating-timer-finish').click(); // tap 1
  await expect(page.getByText('What did you do?')).toBeVisible();
  await page.getByLabel('What did you do?').fill('First pass done');
  await page.getByRole('button', { name: 'Save', exact: true }).click(); // tap 2
  await expect(page.getByTestId('focus-panel')).toHaveCount(0);
  await expect(pills(page)).toHaveCount(0);
  await expect(page.getByText('Saved 12 min')).toBeVisible();
});

test('an end time edited in the finish step is what gets saved', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 3, 8, 10, 0, 0) });
  await openDemo(page);
  await pickTodayPane(page, 'Tasks');
  await page.getByTestId('task-timer-button').last().click();
  await page.clock.fastForward('01:30:00');
  await page.waitForTimeout(1200);
  await pills(page).first().click({ position: { x: 40, y: 22 } });
  await expect(page.getByTestId('focus-panel')).toBeVisible();
  await page.getByRole('button', { name: 'Finish', exact: true }).click();
  await page.getByRole('button', { name: /Ends now/ }).click();
  await page.getByLabel('End time').fill('10:40');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await pickTodayPane(page, 'Recap');
  const row = page.locator('li, div').filter({ hasText: /^10:00\s*Draft project notes/ }).last();
  await expect(row).toBeVisible();
  await expect(row.getByText(/^(39|40)m$/)).toBeVisible();
  await expect(page.getByText('1h 30m', { exact: true })).toHaveCount(0);
});

test.describe('sheet stays on screen (360x740)', () => {
  test.use({ viewport: { width: 360, height: 740 } });

  test('long title: running view and finish step fit the viewport', async ({ page }) => {
    const title = '准备季度规划评审材料并同步给整个领导团队以及所有相关的合作伙伴负责人';
    await openDemo(page);
    await pickTodayPane(page, 'Tasks');
    const composer = page.getByPlaceholder(/Add a task/i).first();
    await composer.fill(title);
    await composer.press('Enter');
    await expect(page.getByText(title).first()).toBeVisible();
    await page.getByTestId('task-timer-button').last().click();
    await pills(page).first().click({ position: { x: 40, y: 22 } });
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
    await expectInViewport(page, page.getByLabel('What did you do?'), 'note');
    await expectInViewport(page, page.getByRole('button', { name: 'Save', exact: true }), 'save');
    await expectInViewport(page, page.getByRole('button', { name: "Don't save" }), "don't save");
    await expectInViewport(page, page.getByRole('button', { name: 'Keep going' }), 'keep going');
    await page.getByRole('button', { name: /Ends now/ }).click();
    await expectInViewport(page, page.getByLabel('End time'), 'end input');
    await expectInViewport(page, page.getByRole('button', { name: 'Now', exact: true }), 'now');
  });
});
