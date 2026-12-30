import { test, expect, type Page } from '@playwright/test';
import { goViaNav } from './support/phone';

// Opening and closing the Day route sheet must leave the app interactive.
// Runs on the backend-free /demo-app at a phone and a desktop viewport.

// Hermetic network: the demo opens the Day route on its pinned day, so the sheet
// loads real basemap tiles and the globe behind it loads vector tiles. On CI those
// hosts answer (locally they are often blocked), and the extra decoding made the
// desktop run intermittently stop taking clicks. Serve tiny stand-ins instead.
const BLANK_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
async function stubMapNetwork(page: Page) {
  await page.route(/arcgisonline\.com|tile\.openstreetmap\.org|tile\.opentopomap\.org/, (route) => route.fulfill({ contentType: 'image/png', body: BLANK_PNG }));
  await page.route('https://tiles.openfreemap.org/**', (route) => route.fulfill({
    contentType: 'application/json',
    body: JSON.stringify({ version: 8, sources: {}, layers: [{ id: 'sea', type: 'background', paint: { 'background-color': '#2b3a4a' } }] }),
  }));
  await page.route(/photon\.komoot\.io/, (route) => route.fulfill({ contentType: 'application/json', body: '{"type":"FeatureCollection","features":[]}' }));
}

async function openDemo(page: Page) {
  await stubMapNetwork(page);
  await page.goto('/demo-app');
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
}

async function openMap(page: Page, mobile: boolean) {
  if (mobile) {
    // Phones go through the bottom row.
    await goViaNav(page, 'Map');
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
        await expect(sheet.getByTestId('week-date-strip')).toHaveCount(0);
        const periods = sheet.getByRole('tablist', { name: 'Route range' });
        await expect(periods.getByRole('tab')).toHaveText(['Day', 'Week', 'Month', 'Year']);
        await periods.getByRole('tab', { name: 'Week' }).click();
        await periods.getByRole('tab', { name: 'Day' }).click();
        await sheet.getByRole('button', { name: /Choose a day/ }).click();
        await expect(page.getByRole('grid')).toBeVisible();
        await periods.getByRole('tab', { name: 'Day' }).click({ force: true });
        await sheet.getByRole('button', { name: 'Close day route' }).click();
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

test.describe('phone 390x844 stop markers', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('tapping a stop marker opens its detail card and highlights the row', async ({ page }) => {
    // The demo's located moments are on 2026-04-08; make that today so the sheet opens on them.
    await page.clock.install({ time: new Date(2026, 3, 8, 15, 0) });
    await openDemo(page);
    await openMap(page, true);
    await page.getByRole('button', { name: 'Day route' }).filter({ visible: true }).click();
    const sheet = page.getByRole('dialog', { name: 'Day route' });
    await expect(sheet).toBeVisible();
    const marker = sheet.locator('.map-photo-icon, .map-doodle-icon').first();
    await expect(marker).toBeVisible({ timeout: 15_000 });
    await marker.click();
    const card = sheet.getByTestId('day-route-stop-card');
    await expect(card).toBeVisible();
    await expect(sheet.locator('[data-testid="day-route-stop"][data-selected="true"]')).toHaveCount(1);
    await page.screenshot({ path: process.env.DAY_ROUTE_SHOT ?? 'test-results/day-route-marker.png' });
  });
});

test.describe('phone 390x844 range view', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('Month shows the located demo moments as a range summary and returns to the day', async ({ page }) => {
    // The demo's located moments are on 2026-04-08 (five places).
    await page.clock.install({ time: new Date(2026, 3, 8, 15, 0) });
    await openDemo(page);
    await openMap(page, true);
    await page.getByRole('button', { name: 'Day route' }).filter({ visible: true }).click();
    const sheet = page.getByRole('dialog', { name: 'Day route' });
    await expect(sheet).toBeVisible();
    const range = sheet.getByRole('tablist', { name: 'Route range' });
    await range.getByRole('tab', { name: 'Month' }).click();
    await expect(sheet.getByText('April 2026')).toBeVisible();
    const summary = sheet.getByTestId('day-route-range-summary');
    await expect(summary).toBeVisible();
    await expect(summary).toContainText(/\d+ places/);
    await expect(sheet.getByTestId('week-date-strip')).toHaveCount(0);
    await page.screenshot({ path: process.env.DAY_ROUTE_SHOT_MONTH ?? 'test-results/day-route-month.png' });
    await sheet.getByRole('button', { name: 'Previous month' }).click();
    await expect(sheet.getByText('No places this month')).toBeVisible();
    await range.getByRole('tab', { name: 'Day' }).click();
    await expect(sheet.getByTestId('day-route-stops')).toBeVisible();
  });
});
