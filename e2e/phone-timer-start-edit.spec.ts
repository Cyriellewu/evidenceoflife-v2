import { test, expect, type Page } from '@playwright/test';
import { expectNoHorizontalOverflow, expectTapTarget } from './support/layout';
import { pickTodayPane } from './support/phone';
import { openStress, shot, STRESS, taskRow } from './support/stress';

// Phone matrix: "I only started the timer at 4, but I really began at 2." The
// running card has a quiet "from 16:00" under the clock; one tap opens
// small chips (−1h, −15m, −5m, +5m), the clock follows at once, and the saved
// session is ~2 h starting at 14:00. On the finish screen start and end are
// plain time fields beside each other (one screen, no "change" step).

// The task's own pill (the fixture's running step has a capsule labelled "task · step").
const pill = (page: Page) => page.locator(`[data-floating-timer][aria-label^="${STRESS.longEn} ·"]:visible`).filter({ hasNotText: 'Rehearse' });
const earlier1h = (page: Page) => page.getByRole('button', { name: 'Start 60 min earlier' });

async function startAtFour(page: Page) {
  await page.clock.install({ time: new Date(2026, 3, 8, 16, 0, 0) });
  await openStress(page);
  await taskRow(page, STRESS.longEn).getByTestId('task-timer-button').first().click();
  await expect(pill(page)).toHaveCount(1);
  await page.clock.fastForward('01:00');
}

test.describe('Correcting the timer start @phone', () => {
  test('running: two taps on −1h, finish, ~2 h is saved from 14:00', async ({ page }, info) => {
    await startAtFour(page);
    await pill(page).click();
    const panel = page.getByTestId('focus-panel');
    await expect(panel).toHaveAttribute('data-layout', 'b');

    const line = page.getByTestId('focus-start-line');
    await expect(line).toContainText('from 16:00');
    await expectTapTarget(line, 44);
    await line.click();
    const chips = page.getByTestId('focus-start-chips');
    await expect(chips).toBeVisible();
    await expect(panel.locator('input[type="time"]')).toHaveCount(0);
    for (const name of ['Start 60 min earlier', 'Start 15 min earlier', 'Start 5 min earlier', 'Start 5 min later']) {
      await expectTapTarget(page.getByRole('button', { name }), 44);
    }
    await shot(page, info, 'start-chips');
    await earlier1h(page).click();
    await earlier1h(page).click();
    await expect(page.getByTestId('focus-clock')).toHaveText(/^2:01:\d\d$/);
    await expect(line).toContainText('from 14:00');
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(chips).toHaveCount(0);
    await expectNoHorizontalOverflow(page);

    await page.getByTestId('focus-finish').click();
    await expect(page.getByLabel('Start time')).toHaveValue('14:00');
    // Keep the task open (bar below 100%) so the toast and the Recap row show the session.
    await page.getByRole('slider', { name: 'Progress' }).focus();
    await page.keyboard.press('ArrowLeft');
    await page.getByRole('button', { name: 'Save 95%', exact: true }).click();
    await expect(page.getByTestId('focus-panel')).toHaveCount(0);
    await expect(page.getByText(/^Saved 12[01] min/)).toBeVisible();

    await pickTodayPane(page, 'Recap');
    const row = page.locator('li, div').filter({ hasText: new RegExp(`^14:00(\\s*saved)?\\s*${STRESS.longEn}`) }).last();
    await expect(row).toBeVisible();
    await expect(row.getByText(/^2h( ?1m)?$/)).toBeVisible();
  });

  test('finish screen: start and end are time fields there; a start past the 8 h cap blocks Done', async ({ page }) => {
    await startAtFour(page);
    await page.getByTestId('floating-timer-finish').filter({ visible: true }).click();
    const start = page.getByLabel('Start time');
    await expect(start).toHaveValue('16:00');
    await expectTapTarget(start, 44);
    await expectTapTarget(page.getByLabel('End time'), 44);
    // The earliest start is 08:02 (8 h back).
    await start.fill('07:00');
    await expect(page.getByRole('alert')).toContainText("Start can't be earlier than");
    await expect(page.getByTestId('focus-save')).toBeDisabled();
    await start.fill('15:00');
    await expect(page.getByTestId('focus-finish-step')).toContainText('1h 1m');
    await expectNoHorizontalOverflow(page);
    await page.getByRole('slider', { name: 'Progress' }).focus();
    await page.keyboard.press('ArrowLeft');
    await page.getByRole('button', { name: 'Save 95%', exact: true }).click();
    await expect(page.getByText(/^Saved 6[01] min/)).toBeVisible();
  });
});
