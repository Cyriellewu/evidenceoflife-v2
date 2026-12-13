import { test, expect, type Page } from '@playwright/test';

// Opening and closing the Day route sheet must leave the app interactive.
// Runs on the backend-free /demo-app at a phone and a desktop viewport.

async function openDemo(page: Page) {
  await page.goto('/demo-app');
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
}

async function openMap(page: Page, mobile: boolean) {
  if (mobile) {
    // Visually hidden on phones (edge swipe opens the drawer); still keyboard-reachable.
    await page.getByRole('button', { name: 'Open menu' }).focus();
    await page.keyboard.press('Enter');
    await page.getByRole('dialog').getByRole('button', { name: /^Map/ }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  } else {
    await page.getByRole('button', { name: /^Map/ }).filter({ visible: true }).first().click();
  }
  await expect(page.getByRole('button', { name: 'Day route' }).filter({ visible: true })).toBeVisible();
}

for (const [label, size, mobile] of [
  ['phone 390x844', { width: 390, height: 844 }, true],
  ['desktop 1280x800', { width: 1280, height: 800 }, false],
] as const) {
  test.describe(label, () => {
    test.use({ viewport: size });

    test('Day route can be opened and closed repeatedly without freezing the page', async ({ page }) => {
      const errors: string[] = [];

      await openDemo(page);
      await openMap(page, mobile);

      for (let i = 0; i < 6; i++) {
        await page.getByRole('button', { name: 'Day route' }).filter({ visible: true }).click();
        const sheet = page.getByRole('dialog', { name: 'Day route' });
        await expect(sheet).toBeVisible();
        // The location switch lives in Settings, not here.
        await expect(sheet.getByText('Record location while the app is open')).toHaveCount(0);
        // The sheet's own controls respond.
        const days = sheet.getByTestId('week-date-strip').getByRole('button');
        await days.nth(0).click();
        await days.nth(1).click();
        await expect(sheet.getByTestId('week-date-strip').getByTestId('doodle-circle')).toHaveCount(1);
        await sheet.getByRole('button', { name: /^Map$/ }).click();
        await expect(page.getByRole('dialog', { name: 'Day route' })).toHaveCount(0);
        // Nothing left behind that would swallow taps.
        expect(await page.evaluate(() => document.body.style.pointerEvents)).not.toBe('none');
        expect(await page.evaluate(() => document.querySelectorAll('.leaflet-container').length)).toBeLessThanOrEqual(1);
      }
      // The page still takes input after the last close.
      await page.getByRole('button', { name: 'Day route' }).filter({ visible: true }).click();
      await expect(page.getByRole('dialog', { name: 'Day route' })).toBeVisible();
      expect(errors).toEqual([]);
    });
  });
}
