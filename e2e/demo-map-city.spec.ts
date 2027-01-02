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
  await page.getByText(/^\d+ places?$/).first().click();
  await expect(page.getByTestId('places-heading-row')).toBeVisible();
}

test.describe('Map world view', () => {
  // Map redesign (2026-12): no app top bar; the find-a-place line and Day route are the first row, then the globe.
  test('no app top bar above the globe, Day route beside the search, and no unnamed cities', async ({ page }) => {
    await page.route('**/data.cityofnewyork.us/**', (route) => route.abort());
    await page.goto('/demo-app');
    await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
    await goViaNav(page, 'Map');
    await expect(page.getByText('Visited cities')).toBeVisible();
    await expect(page.getByTestId('mobile-top-bar')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Day route' })).toBeVisible();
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

  test('every marker stays inside the map after switching the kind of place', async ({ page }) => {
    await openCityView(page);
    const container = page.locator('.leaflet-container');
    const markers = page.locator('.leaflet-marker-icon:not(.neighborhood-area-label)');
    await expect(markers.first()).toBeVisible();
    // PM audit #39: the kinds are slashed words (no bordered pills, no counts).
    const chips = page.getByTestId('place-kind').getByRole('tab');
    await expect(chips.filter({ hasText: /\d/ })).toHaveCount(0);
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

  // Owner (2026-12-28): one flat list of quiet lines, no collapsible campus / street groups.
  test('search pill sits in the places row, and places are one flat list', async ({ page }) => {
    await openCityView(page);
    const row = page.getByTestId('places-heading-row');
    await expect(row.getByRole('button', { name: 'Search places' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Search places' })).toHaveCount(1);

    await expect(page.getByRole('button', { name: /Columbia University/ })).toHaveCount(0);
    await expect(page.getByTestId('place-list').getByText('Lerner Hall')).toBeVisible();

    await row.getByRole('button', { name: 'Search places' }).click();
    await page.getByRole('textbox', { name: 'Search places' }).fill('joe');
    await expect(page.getByText('Joe Coffee').first()).toBeVisible();
  });

  // PM audit #39 (owner: "the same place… saved several times over"): one line per place,
  // one coloured icon, "date · N visits", no photo tile, no grey box; tapping opens its visits.
  test('one row per place, each a quiet line that opens that place', async ({ page }) => {
    await openCityView(page);
    const rows = page.getByTestId('place-list').getByTestId('place-row');
    await expect(rows.first()).toBeVisible();
    const names = await rows.evaluateAll((els) => els.map((el) => el.querySelector('p')?.textContent ?? ''));
    expect(names.length).toBeGreaterThan(3);
    expect(new Set(names).size, `duplicate place rows: ${names.join(', ')}`).toBe(names.length);
    const heading = await page.getByTestId('places-heading-row').getByRole('heading').textContent();
    expect(heading).toContain(`(${names.length})`);
    const looks = await rows.evaluateAll((els) => els.map((el) => ({
      icons: el.querySelectorAll('svg').length,
      imgs: el.querySelectorAll('img').length,
      bg: getComputedStyle(el).backgroundColor,
      border: getComputedStyle(el).borderTopWidth,
    })));
    for (const l of looks) {
      expect(l).toMatchObject({ icons: 1, imgs: 0, border: '0px' });
      expect(l.bg).toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
    }
    await expect(rows.first().getByTestId('place-card-meta')).toHaveText(/^.+ · \d+ visits?$/);
    await page.getByTestId('place-list').getByRole('button', { name: /^Riverside Park —/ }).click();
    await expect(page.getByTestId('place-page-title')).toHaveText('Riverside Park');
  });

  // Owner (2026-12-28): the place page was a running log of boxed visits, each with "View that day".
  test('a place page is photos first, then one quiet row per day that opens the day', async ({ page }) => {
    await openCityView(page);
    await page.getByTestId('place-list').getByRole('button', { name: /^Riverside Park —/ }).click();
    const sheet = page.getByTestId('place-page');
    await expect(sheet.getByTestId('place-page-title')).toHaveText('Riverside Park');
    await expect(sheet.getByTestId('place-photo-grid')).toBeVisible();
    await expect(sheet.getByText(/View that day/)).toHaveCount(0);
    const rows = sheet.getByTestId('place-visit-row');
    await expect(rows).toHaveCount(2);
    await rows.first().click();
    await expect(page.getByTestId('place-page')).toHaveCount(0);
  });
});
