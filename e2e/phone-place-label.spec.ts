import { test, expect } from '@playwright/test';
import { switchToRecap } from './support/phone';

// Place names on the Recap keepsake postmark and the polaroid caption (375 / 390 / 430,
// plus 375 dark), on the backend-free demo. Owner report: after picking "Columbia
// University" the place read "New Yo…" / "Columbi a…": names were clamped and cut.
// Rule (src/lib/placeLabel.ts): one line, else place then city on two lines, and
// a short form only for a very long name. Nothing is clipped by CSS.

test.describe('place names are never cut @phone', () => {
  test('the keepsake postmark and the photo caption write the place whole', async ({ page }) => {
    // The plain demo (the stress fixture leaves the keepsake out).
    await page.goto('/demo-app');
    await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
    await switchToRecap(page);

    const mark = page.locator('[data-kind="sticker"]').getByTestId('keepsake-postmark');
    await mark.scrollIntoViewIfNeeded();
    const lines = mark.getByTestId('postmark-place-line');
    await expect(lines.first()).toBeVisible();
    expect((await lines.allTextContents()).join(' ')).toBe('Joe Coffee');
    for (const line of await lines.all()) {
      const fits = await line.evaluate((el) => el.scrollWidth <= el.clientWidth + 1 && getComputedStyle(el).overflow !== 'hidden');
      expect(fits, 'a postmark line is not clipped').toBe(true);
    }

    const cap = page.getByTestId('photo-caption').first();
    await cap.scrollIntoViewIfNeeded();
    await expect(cap).not.toHaveText(/…/);
    const capStyle = await cap.evaluate((el) => ({ overflow: getComputedStyle(el).textOverflow, fits: el.scrollWidth <= el.clientWidth + 1 }));
    expect(capStyle).toEqual({ overflow: 'clip', fits: true });
  });
});
