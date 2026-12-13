import { test, expect } from '@playwright/test';

test.describe('demo doodles', () => {
  test('the week strip circles the demo day', async ({ page }) => {
    await page.goto('/demo-app');
    await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
    const circle = page.getByTestId('week-date-strip').getByTestId('doodle-circle');
    await expect(circle).toHaveCount(1);
    await expect(circle).toBeVisible();
  });
});
