import { test, expect, type Page } from '@playwright/test';
import { expectNoHorizontalOverflow, expectTapTarget } from './support/layout';
import { pickTodayPane } from './support/phone';
import { openStress, shot, STRESS, taskRow } from './support/stress';

// Phone matrix: "I only started the timer at 4, but I really began at 2." The
// running journal page has a quiet "Started 16:00" line under the title; it
// opens a time picker, the clock jumps to the corrected time at once, and the
// saved session is ~2 h starting at 14:00. The same edit sits beside "Ends" on
// "What did you do?".

const bubble = (page: Page) => page.locator('[data-floating-timer][data-bubble="journal"]:visible');

async function startAtFour(page: Page) {
  await page.clock.install({ time: new Date(2026, 3, 8, 16, 0, 0) });
  await openStress(page);
  await taskRow(page, STRESS.longEn).getByTestId('task-timer-button').first().click();
  await expect(bubble(page)).toHaveCount(1);
  await page.clock.fastForward('01:00');
}

test.describe('Correcting the timer start @phone', () => {
  test('running: set the start 2 h earlier, finish, ~2 h is saved from 14:00', async ({ page }, info) => {
    await startAtFour(page);
    await bubble(page).click();
    const panel = page.getByTestId('focus-panel');
    await expect(panel).toHaveAttribute('data-layout', 'journal');

    const line = page.getByTestId('focus-start-line');
    await expect(line).toContainText('Started 16:00');
    await expectTapTarget(line, 44);
    await shot(page, info, 'start-line');
    await line.click();
    await page.getByLabel('Start time').fill('14:00');
    await page.getByRole('button', { name: 'Set', exact: true }).click();
    await expect(page.getByTestId('focus-clock')).toHaveText(/^2:01:\d\d$/);
    await expect(page.getByTestId('focus-start-line')).toContainText('Started 14:00');
    await expectNoHorizontalOverflow(page);

    await page.getByTestId('focus-finish').click();
    await expect(page.getByText('What did you do?')).toBeVisible();
    await expect(page.getByTestId('focus-start-change')).toContainText('Started 14:00');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByTestId('focus-panel')).toHaveCount(0);
    await expect(page.getByText(/^Saved 12[01] min/)).toBeVisible();

    await pickTodayPane(page, 'Recap');
    const row = page.locator('li, div').filter({ hasText: new RegExp(`^14:00\\s*${STRESS.longEn}`) }).last();
    await expect(row).toBeVisible();
    await expect(row.getByText(/^2h(1m)?$/)).toBeVisible();
  });

  test('"What did you do?": start sits beside the end; a bad start blocks Save', async ({ page }) => {
    await startAtFour(page);
    await bubble(page).click();
    await page.getByTestId('focus-finish').click();
    const change = page.getByTestId('focus-start-change');
    await expect(change).toContainText('Started 16:00');
    await expectTapTarget(change, 44);
    await change.click();
    await page.getByLabel('Start time').fill('06:00');
    await expect(page.getByRole('alert')).toContainText('Earliest start is 08:02');
    await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
    await page.getByLabel('Start time').fill('15:00');
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(page.getByTestId('focus-finish-step')).toContainText('1h 1m');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText(/^Saved 6[01] min/)).toBeVisible();
  });
});
