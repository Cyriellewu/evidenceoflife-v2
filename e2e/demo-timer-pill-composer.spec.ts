import { test, expect, type Page } from '@playwright/test';
import { expectNoOverlap } from './support/layout';
import { openStress } from './support/stress';

// Desktop: the floating timer pill rests bottom-right. It used to sit on the
// end of the Upcoming composer (its send arrow) on Deadlines and Habits, and
// could reach Notes' composer on narrower windows. Those pages now keep the
// pill's reserve (`--timer-pill-reserve`) free below the composer.

const pill = (page: Page) => page.getByTestId('shell-timer-chips');
const composer = (page: Page) => page.locator('main [data-testid="composer-box"]').filter({ visible: true }).last();

for (const width of [1440, 1024]) {
  test.describe(`timer pill and the composer (desktop ${width})`, () => {
    test.use({ viewport: { width, height: width === 1440 ? 900 : 768 } });

    test('Upcoming › Deadlines and Habits keep their composer clear of the pill', async ({ page }) => {
      // The stress day has a timer running; Day's Tasks pane shows its own dock instead of the pill.
      await openStress(page);
      await page.getByTestId('plan-shortcuts').getByRole('button', { name: 'Upcoming' }).click();
      await expect(composer(page)).toBeVisible();
      await expect(pill(page)).toBeVisible();
      await expectNoOverlap(pill(page), composer(page));
      await page.getByRole('tab', { name: 'Habits' }).click();
      await expect(page.getByPlaceholder('New habit…')).toBeVisible();
      await expectNoOverlap(pill(page), composer(page));
    });

    test('Notes keeps its composer clear of the pill', async ({ page }) => {
      await openStress(page);
      await page.getByTestId('day-sticky-note').click();
      await expect(composer(page)).toBeVisible();
      await expect(pill(page)).toBeVisible();
      await expectNoOverlap(pill(page), composer(page));
    });
  });
}
