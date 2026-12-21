import { test, expect, type Page } from '@playwright/test';
import { expectNoHorizontalOverflow, expectNoOverlap, expectNotClipped, expectTapTarget, settle } from './support/layout';
import { goViaNav, pickTodayPane } from './support/phone';
import { openStress, shot, STRESS, taskRow } from './support/stress';

// Phone matrix: the minimised focus timer is the small pill with its Finish
// button inside (owner, 2026-12-20: back to the earlier, smaller timer), so
// ending + saving stays two taps. The pill never covers the composer, the Today
// switcher or the screen edge, and Finish opens the finish step (bar at 100% + Done).
// `?timer=page` keeps the round journal bubble with a pencilled Finish beside it.

const pill = (page: Page) => page.locator('[data-floating-timer]:visible').filter({ hasText: STRESS.longZh.slice(0, 4) });
const bubble = (page: Page) => page.locator('[data-floating-timer][data-bubble="journal"]:visible');
const finish = (page: Page) => page.getByTestId('floating-timer-finish').filter({ visible: true });

async function startLongZhTimer(page: Page, path?: string) {
  await openStress(page, path);
  await taskRow(page, STRESS.longZh).getByTestId('task-timer-button').first().click();
  await expect(finish(page)).toHaveCount(1);
  await settle(finish(page));
}

async function expectFinishSitsWell(page: Page) {
  const f = finish(page);
  await expect(f).toHaveAccessibleName('Finish');
  await expectTapTarget(f, 44);
  await expectNotClipped(f);
  await expect(pill(page)).toHaveCount(1);
  await expect(pill(page)).not.toHaveAttribute('data-bubble');
  const vp = page.viewportSize()!;
  for (const loc of [f, pill(page)]) {
    const box = (await loc.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(vp.width);
    expect(box.y + box.height).toBeLessThanOrEqual(vp.height);
  }
  await expectNoHorizontalOverflow(page);
}

test.describe('Phone timer pill Finish @phone', () => {
  test('on Plan: the pill sits clear of the composer and switcher; Finish, Done', async ({ page }, info) => {
    await startLongZhTimer(page);
    await expectFinishSitsWell(page);
    await expect(bubble(page)).toHaveCount(0);
    await expectNoOverlap(pill(page), page.getByTestId('composer-box'));
    await expectNoOverlap(pill(page), page.getByTestId('today-switcher-chip'));
    await shot(page, info, 'pill-finish-plan');

    await finish(page).click();
    const panel = page.getByTestId('focus-panel');
    await expect(panel).toBeVisible();
    await expect(panel).toHaveAttribute('data-layout', 'b');
    await expect(panel).not.toHaveAttribute('data-step', 'running');
    await expect(page.getByRole('slider', { name: 'Progress' })).toHaveAttribute('aria-valuenow', '100');
    await page.getByTestId('focus-save').click();
    await expect(page.getByTestId('focus-panel')).toHaveCount(0);
    await expect(page.locator('[data-floating-timer]:visible').filter({ hasText: STRESS.longZh.slice(0, 4) })).toHaveCount(0);
  });

  test('on the Recap pane and on Calendar the same Finish sits clear and opens the finish step', async ({ page }, info) => {
    await startLongZhTimer(page);
    await pickTodayPane(page, 'Recap');
    await settle(finish(page));
    await expectFinishSitsWell(page);
    const composer = page.getByPlaceholder('What happened?');
    if (await composer.isVisible()) await expectNoOverlap(pill(page), composer);

    await goViaNav(page, 'Calendar');
    await settle(finish(page));
    await expectFinishSitsWell(page);
    await shot(page, info, 'pill-finish-calendar');
    await finish(page).click();
    await expect(page.getByTestId('focus-finish-step')).toBeVisible();
    await expect(page.getByTestId('focus-save')).toBeVisible();
  });

  test('?timer=page: the round bubble keeps its pencilled Finish beside it', async ({ page }) => {
    await startLongZhTimer(page, '/demo-app?timer=page');
    await expect(bubble(page)).toHaveCount(1);
    const f = finish(page);
    await expect(f).toHaveText('Finish');
    await expect(f).toHaveAccessibleName(`Finish · ${STRESS.longZh}`);
    await expectTapTarget(f, 44);
    await expectNoOverlap(f, bubble(page));
    await f.click();
    await expect(page.getByTestId('focus-finish-step')).toBeVisible();
  });
});
