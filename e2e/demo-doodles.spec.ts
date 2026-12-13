import { test, expect } from '@playwright/test';

test.describe('demo doodles', () => {
  test('the week strip circles the demo day', async ({ page }) => {
    await page.goto('/demo-app');
    await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
    const circle = page.getByTestId('week-date-strip').getByTestId('doodle-circle');
    await expect(circle).toHaveCount(1);
    await expect(circle).toBeVisible();
  });

  test('the recap timeline hangs its entries on a wavy doodle line', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/demo-app');
    await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
    const stream = page.getByTestId('recap-stream').first();
    await expect(stream).toBeVisible({ timeout: 20_000 });
    await expect(stream.getByTestId('doodle-wavy-line')).toHaveCount(1);
    const dots = stream.getByTestId('recap-stream-dot');
    expect(await dots.count()).toBeGreaterThan(0);
    await expect(stream.getByTestId('doodle-node').first()).toBeVisible();
    const box = await stream.getByTestId('doodle-wavy-line').boundingBox();
    expect(box?.height ?? 0).toBeGreaterThan(100);
  });
});
