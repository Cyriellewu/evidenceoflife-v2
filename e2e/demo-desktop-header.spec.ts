import { test, expect, type Page } from '@playwright/test';

async function open(page: Page) {
  await page.goto('/demo-app');
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
}

for (const width of [1100, 1440, 2000]) {
  test.describe(`desktop ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });

    test('Plan/Recap pill sits fully inside the header, above the week strip', async ({ page }) => {
      await open(page);
      const header = page.getByTestId('today-header');
      const toggle = page.getByTestId('today-mode-toggle-plan');
      const hb = (await header.boundingBox())!;
      const tb = (await toggle.boundingBox())!;
      expect(tb.y + tb.height).toBeLessThanOrEqual(hb.y + hb.height + 0.5);
    });

    test('Recap shows Your day only: no time breakdown, priorities or focused row', async ({ page }) => {
      await open(page);
      await page.getByTestId('today-mode-toggle-recap').click();
      await expect(page.getByText('Time breakdown')).toHaveCount(0);
      await expect(page.getByText(/Your first \d+ tasks/)).toHaveCount(0);
      await expect(page.getByText('Priorities', { exact: true })).toHaveCount(0);
      await expect(page.getByLabel('Collapse execution')).toHaveCount(0);
    });
  });
}

for (const width of [1280, 1440]) {
  test.describe(`desktop header balance ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });

    test('date and Plan/Recap toggle use the row: toggle at far right, no overlap', async ({ page }) => {
      await open(page);
      const header = (await page.getByTestId('today-header').boundingBox())!;
      const month = (await page.getByTestId('today-month').boundingBox())!;
      const toggle = (await page.getByTestId('today-mode-toggle-plan').locator('xpath=..').boundingBox())!;
      // Toggle hugs the right edge of the header (within the gutter).
      expect(header.x + header.width - (toggle.x + toggle.width)).toBeLessThan(40);
      // Date block ends well before the toggle starts.
      expect(toggle.x - (month.x + month.width)).toBeGreaterThan(48);
    });
  });
}
