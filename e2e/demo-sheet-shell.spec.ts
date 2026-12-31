import { test, expect, type Page } from '@playwright/test';
import { goViaNav } from './support/phone';

// pm audit #37: the Calendar event card is the shared sheet. Title + borderless ×,
// Esc closes on desktop, × closes on a phone, and it is a real dialog (focus stays inside).
async function openDayView(page: Page, mobile: boolean) {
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
  test.describe(`event sheet (${label})`, () => {
    test.use({ viewport: size, isMobile: mobile, hasTouch: mobile });

    test('one header (title + ×) and it closes', async ({ page }) => {
      await openDayView(page, mobile);
      // Calendar › Day is the Plan timeline (pm audit #7): a block there opens this card.
      const title = 'Call home';
      await page.getByTestId('calendar-day-timeline').locator('[data-plan-block="true"]').filter({ hasText: title }).first().click();
      const sheet = page.getByTestId('event-detail-popup');
      await expect(sheet).toBeVisible();
      await expect(sheet).toHaveAttribute('role', 'dialog');
      await expect(sheet.getByTestId('sheet-shell-header')).toContainText(title.slice(0, 8));
      await expect(sheet.getByRole('button', { name: 'Close' })).toHaveCount(1);
      if (mobile) await sheet.getByRole('button', { name: 'Close' }).click();
      else await page.keyboard.press('Escape');
      await expect(sheet).toHaveCount(0);
    });
  });
}
