import { test, expect, type Page } from '@playwright/test';
import { goViaNav } from './support/phone';

// pm audit #7: Calendar › Day renders the same timeline as Day › Timeline
// (PlanTimelineView), without Rest / auto-plan, and a tap opens the event card.
async function openCalendarDay(page: Page, mobile: boolean) {
  await page.goto('/demo-app');
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
  if (mobile) await goViaNav(page, 'Calendar');
  else await page.getByRole('complementary').getByRole('button', { name: 'Calendar', exact: true }).click();
  await page.getByRole('tab', { name: 'Day', exact: true }).first().click();
}

for (const [label, size, mobile] of [
  ['phone 390x844', { width: 390, height: 844 }, true],
  ['desktop 1280x800', { width: 1280, height: 800 }, false],
] as const) {
  test.describe(`Calendar Day timeline (${label})`, () => {
    test.use({ viewport: size, isMobile: mobile, hasTouch: mobile });

    test('renders the Plan timeline blocks and opens the event card on tap', async ({ page }) => {
      await openCalendarDay(page, mobile);
      const day = page.getByTestId('calendar-day-timeline');
      await expect(day.locator('[data-plan-timeline="true"]')).toBeVisible();
      await expect(day.getByTestId('timeline-time-rail')).toBeVisible();
      const blocks = day.locator('[data-plan-block="true"]');
      expect(await blocks.count()).toBeGreaterThan(1);
      // Plan-only chrome stays on Plan.
      await expect(day.getByRole('button', { name: /^(😴\s*)?Rest$/ })).toHaveCount(0);
      await expect(day.getByTestId('auto-plan-button')).toHaveCount(0);

      // No planned-vs-actual here (owner: no "should have"): no dashed plan ghosts,
      // no "later" chips, no free-gap labels, no "left today" pill.
      await expect(day.locator('[data-plan-block="true"] [data-dashed="true"]')).toHaveCount(0);
      await expect(day.getByTestId('timeline-delta-chip')).toHaveCount(0);
      await expect(day.getByText(/\b(later|earlier)\b/)).toHaveCount(0);
      await expect(day.getByText('left today')).toHaveCount(0);

      // Opens at the first entry: the first block is in view without scrolling.
      await expect(blocks.first()).toBeInViewport();

      await blocks.filter({ hasText: 'Call home' }).first().click();
      const card = page.getByTestId('event-detail-popup');
      await expect(card).toBeVisible();
      await expect(card.getByTestId('sheet-shell-header')).toContainText('Call home');
      await expect(page.getByTestId('timeline-entry-editor')).toHaveCount(0);
    });
  });
}
