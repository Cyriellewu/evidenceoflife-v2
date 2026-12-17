import { test, expect, type Page } from '@playwright/test';
import { goViaNav } from './support/phone';

// Map tab, city view, on the backend-free /demo-app (390x844).
test.use({ viewport: { width: 390, height: 844 } });

async function openCityView(page: Page) {
  // Neighbourhood outlines come from NYC open data; keep the run offline and
  // deterministic (their label markers are not places and are excluded below).
  await page.route('**/data.cityofnewyork.us/**', (route) => route.abort());
  await page.goto('/demo-app');
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
  await goViaNav(page, 'Map');
  await expect(page.getByText('Visited cities')).toBeVisible();
  await expect(page.getByText(/^\d+ cit(y|ies) · \d+ countr(y|ies)$/)).toBeVisible();
  await page.getByText(/^\d+ places?$/).first().click();
  await expect(page.getByTestId('places-heading-row')).toBeVisible();
}

test.describe('Map world view', () => {
  test('the top bar above the globe holds the menu button, not a blank band', async ({ page }) => {
    await page.route('**/data.cityofnewyork.us/**', (route) => route.abort());
    await page.goto('/demo-app');
    await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
    await goViaNav(page, 'Map');
    await expect(page.getByText('Visited cities')).toBeVisible();
    const bar = page.getByTestId('mobile-top-bar');
    // Nothing to carry on the world view (no ☰ any more): the bar folds away.
    await expect(bar.getByRole('button', { name: 'Open menu' })).toHaveCount(0);
    expect((await bar.boundingBox())!.height).toBeLessThan(4);
    await expect(page.getByText(/^Unnamed (city|place)$/)).toHaveCount(0);
  });
});

test.describe('Map find a place', () => {
  test('typing finds a place from the world view, and an unmatched query says so', async ({ page }) => {
    await page.route('**/data.cityofnewyork.us/**', (route) => route.abort());
    await page.goto('/demo-app');
    await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
    await goViaNav(page, 'Map');
    await expect(page.getByText('Visited cities')).toBeVisible();
    const search = page.getByRole('textbox', { name: 'Find a place' });
    await search.fill('JOE coffee');
    await expect(page.getByTestId('world-place-results')).toBeVisible();
    await expect(page.getByText('Visited cities')).toHaveCount(0);
    await search.fill('joe');
    const hit = page.getByTestId('world-place-results').getByRole('button', { name: /Joe/i }).first();
    await expect(hit).toBeVisible();
    await search.fill('zzzqq');
    await expect(page.getByText(/Nothing matched/)).toBeVisible();
    await search.fill('');
    await expect(page.getByText('Visited cities')).toBeVisible();
    await search.fill('joe');
    await page.getByTestId('world-place-results').getByRole('button', { name: /Joe/i }).first().click();
    await expect(page.getByTestId('world-place-search')).toHaveCount(0);
  });
});

test.describe('Map city view', () => {
  test('opens framed on the places, not on the Atlantic or North Africa', async ({ page }) => {
    await openCityView(page);
    const container = page.locator('.leaflet-container');
    await expect(container).toBeVisible();
    const markers = page.locator('.leaflet-marker-icon:not(.neighborhood-area-label)');
    await expect(markers.first()).toBeVisible();
    // Places without a photo are hand-drawn doodle pins, not round dots.
    await expect(page.locator('.leaflet-marker-icon.map-doodle-pin svg[data-doodle-pin]').first()).toBeAttached();
    // Give the first fit (and its retries) time to land, then every pin must sit inside the frame.
    await page.waitForTimeout(1800);
    const frame = (await container.boundingBox())!;
    expect(frame.width).toBeGreaterThan(100);
    expect(frame.height).toBeGreaterThan(100);
    const boxes = await markers.evaluateAll((els) => els.map((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    }));
    expect(boxes.length).toBeGreaterThan(0);
    for (const b of boxes) {
      expect(b.x).toBeGreaterThanOrEqual(frame.x);
      expect(b.x).toBeLessThanOrEqual(frame.x + frame.width);
      expect(b.y).toBeGreaterThanOrEqual(frame.y);
      expect(b.y).toBeLessThanOrEqual(frame.y + frame.height);
    }
  });

  test('every marker stays inside the map after switching category chips', async ({ page }) => {
    await openCityView(page);
    const container = page.locator('.leaflet-container');
    const markers = page.locator('.leaflet-marker-icon:not(.neighborhood-area-label)');
    await expect(markers.first()).toBeVisible();
    const chips = page.locator('button[aria-pressed]').filter({ hasText: /\d/ });
    const count = await chips.count();
    expect(count).toBeGreaterThan(1);
    for (let i = 0; i < count; i++) {
      await chips.nth(i).click();
      // The re-fit runs after the markers rebuild and the wrapper settles; on a
      // slow CI runner that can take longer than a fixed wait, so poll for it.
      await expect.poll(async () => {
        const frame = (await container.boundingBox())!;
        const pts = await markers.evaluateAll((els) => els.map((el) => {
          const r = el.getBoundingClientRect();
          return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
        }));
        const outside = pts.filter((b) => b.x < frame.x || b.x > frame.x + frame.width || b.y < frame.y || b.y > frame.y + frame.height);
        return { count: pts.length, outside: outside.length };
      }, { timeout: 8000 }).toMatchObject({ outside: 0 });
      expect(await markers.count()).toBeGreaterThan(0);
    }
  });

  test('search pill sits in the places row, and campus places are grouped', async ({ page }) => {
    await openCityView(page);
    const row = page.getByTestId('places-heading-row');
    await expect(row.getByRole('button', { name: 'Search places' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Search places' })).toHaveCount(1);

    const columbia = page.getByRole('button', { name: /Columbia University/ });
    await expect(columbia).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByText('Lerner Hall')).toBeVisible();
    await columbia.click();
    await expect(columbia).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByText('Lerner Hall')).toHaveCount(0);

    await row.getByRole('button', { name: 'Search places' }).click();
    await page.getByRole('textbox', { name: 'Search places' }).fill('joe');
    await expect(page.getByText('Joe Coffee').first()).toBeVisible();
  });
});
