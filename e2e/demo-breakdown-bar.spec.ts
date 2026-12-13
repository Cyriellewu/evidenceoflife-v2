import { test, expect } from '@playwright/test';

// Recap time-breakdown bar (desktop layout only) is hand-inked with hatching, like "Your day".
test.use({ viewport: { width: 1100, height: 844 } });

test('recap breakdown bar draws inked hatched segments', async ({ page }) => {
  await page.goto('/demo-app');
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
  await page.getByText('Recap', { exact: true }).filter({ visible: true }).first().click();
  const bar = page.getByTestId('doodle-breakdown');
  await expect(bar).toBeVisible();
  await expect(bar.locator('pattern')).toHaveCount(1);
  const segs = page.getByTestId('breakdown-seg');
  expect(await segs.count()).toBeGreaterThan(0);
  await expect(page.getByTestId('breakdown-hit')).toHaveCount(await segs.count());
});
