import { test, expect, type Page } from '@playwright/test';
import { expectNoHorizontalOverflow, expectNoOverlap, expectNotClipped, expectTapTarget, settle } from './support/layout';
import { goViaNav, pickTodayPane } from './support/phone';
import { openStress, shot, STRESS, taskRow } from './support/stress';

// Phone matrix: the minimised focus timer is a round journal bubble with a small
// pencilled Finish beside it (owner: "可以加 finish"), so ending + saving stays two
// taps. Finish never covers the composer, the Today switcher or the screen edge,
// and it opens the timer straight on "What did you do?" + Save.

const bubble = (page: Page) => page.locator('[data-floating-timer][data-bubble="journal"]:visible');
const finish = (page: Page) => page.getByTestId('floating-timer-finish').filter({ visible: true });

async function startLongZhTimer(page: Page) {
  await openStress(page);
  await taskRow(page, STRESS.longZh).getByTestId('task-timer-button').first().click();
  await expect(bubble(page)).toHaveCount(1);
  await expect(finish(page)).toHaveCount(1);
  await settle(finish(page));
}

async function expectFinishSitsWell(page: Page) {
  const f = finish(page);
  await expect(f).toHaveText('Finish');
  await expect(f).toHaveAccessibleName(`Finish · ${STRESS.longZh}`);
  await expectTapTarget(f, 44);
  await expectNotClipped(f);
  await expectNoOverlap(f, bubble(page));
  const vp = page.viewportSize()!;
  const box = (await f.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(vp.width);
  expect(box.y + box.height).toBeLessThanOrEqual(vp.height);
  await expectNoHorizontalOverflow(page);
}

test.describe('Phone timer bubble Finish @phone', () => {
  test('on Plan: beside the bubble, clear of the composer and switcher; one tap to Save', async ({ page }, info) => {
    await startLongZhTimer(page);
    await expectFinishSitsWell(page);
    await expectNoOverlap(finish(page), page.getByTestId('composer-box'));
    await expectNoOverlap(finish(page), page.getByTestId('today-switcher-chip'));
    await shot(page, info, 'bubble-finish-plan');

    await finish(page).click();
    const panel = page.getByTestId('focus-panel');
    await expect(panel).toBeVisible();
    await expect(panel).not.toHaveAttribute('data-step', 'running');
    await expect(page.getByText('What did you do?')).toBeVisible();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByTestId('focus-panel')).toHaveCount(0);
    await expect(bubble(page)).toHaveCount(0);
    await expect(page.getByTestId('floating-timer-finish')).toHaveCount(0);
  });

  test('on the Recap pane and on Calendar the same Finish sits clear and opens Save', async ({ page }, info) => {
    await startLongZhTimer(page);
    await pickTodayPane(page, 'Recap');
    await settle(finish(page));
    await expectFinishSitsWell(page);
    const composer = page.getByPlaceholder('What happened?');
    if (await composer.isVisible()) await expectNoOverlap(finish(page), composer);

    await goViaNav(page, 'Calendar');
    await settle(finish(page));
    await expectFinishSitsWell(page);
    await shot(page, info, 'bubble-finish-calendar');
    await finish(page).click();
    await expect(page.getByText('What did you do?')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeVisible();
  });
});
