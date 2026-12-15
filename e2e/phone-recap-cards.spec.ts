import { test, expect } from '@playwright/test';
import { switchToRecap } from './support/phone';

// Recap cards on a phone (375 / 390 / 430, plus 375 dark), on the backend-free demo.
// Owner report: half-width cards wrapped two-word titles ("Morning reset", "Call home")
// because the done mark sat beside the title and took its width.

test.describe('Recap half-width cards @phone', () => {
  test('a short task title stays on one line; its done mark sits by the time', async ({ page }) => {
    await page.goto('/demo-app');
    await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
    await switchToRecap(page);
    for (const name of ['Morning reset', 'Call home']) {
      const card = page.getByTestId('recap-entry').filter({ hasText: name }).first();
      await card.scrollIntoViewIfNeeded();
      const title = card.getByText(name, { exact: true }).first();
      // offsetHeight: cards are tilted a few degrees, which inflates the on-screen box.
      const lines = await title.evaluate((el) => Math.round((el as HTMLElement).offsetHeight / parseFloat(getComputedStyle(el).lineHeight)));
      expect(lines, `${name} should not wrap`).toBe(1);
      const status = card.getByTestId('recap-todo-status');
      await expect(status).toBeVisible();
      const [s, t] = [(await status.boundingBox())!, (await title.boundingBox())!];
      expect(s.y + s.height, 'done mark is above the title, in the header').toBeLessThanOrEqual(t.y + 1);
    }
  });
});
