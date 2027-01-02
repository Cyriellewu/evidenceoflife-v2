import { test, expect } from '@playwright/test';
import { checkAll, expectMaxLines, expectNoHorizontalOverflow, expectNotClipped } from './support/layout';
import { goViaNav } from './support/phone';
import { openStress, shot } from './support/stress';

// Map list cards on the stress fixture: two nearby small towns (Reno and a
// South Lake Tahoe-like pair of places), a place with a very long name, and a
// city whose country is long ("United Arab Emirates").

// City cards are labelled "Name — N places" (each one carries its travel stamp),
// so selectors match the em dash.
test.describe('Map list @phone', () => {
  test.beforeEach(async ({ page }, info) => {
    await openStress(page);
    await goViaNav(page, 'Map');
    await expect(page.getByText('Visited cities')).toBeVisible();
    await expect(page.locator('[aria-label^="Dubai —"]')).toBeVisible();
    await page.locator('[aria-label^="Dubai —"]').scrollIntoViewIfNeeded();
    await shot(page, info, 'map');
  });

  const CITY_CARDS = '[role="button"][aria-label$="place"], [role="button"][aria-label$="places"]';

  test('city list does not overflow and card titles are not clipped', async ({ page }) => {
    await expectNoHorizontalOverflow(page, { ignore: ['.leaflet-container', '.maplibregl-map'] });
    const cards = page.locator(CITY_CARDS);
    const n = await cards.count();
    expect(n).toBeGreaterThanOrEqual(3);
    await checkAll(Array.from({ length: n }, (_, i): [string, () => Promise<void>] => [`city card ${i}`, () => expectNotClipped(cards.nth(i).locator('p').first())]));
  });

  test('every city card meta line (country · places) is a single line', async ({ page }) => {
    const cards = page.locator(CITY_CARDS);
    const n = await cards.count();
    await checkAll(Array.from({ length: n }, (_, i): [string, () => Promise<void>] => [`city card ${i}`, async () => {
      const meta = cards.nth(i).locator('p').nth(1);
      await meta.scrollIntoViewIfNeeded();
      await expectMaxLines(meta, 1);
    }]));
  });

  test('two different nearby towns are not both named the same', async ({ page }) => {
    const names = await page.locator(CITY_CARDS)
      .evaluateAll((els) => els.map((e) => (e.getAttribute('aria-label') ?? '').split(' — ')[0]));
    expect(new Set(names).size, `duplicate city labels: ${names.join(', ')}`).toBe(names.length);
  });

  test('opened city: every place card meta line is a single line', async ({ page }, info) => {
    await page.locator('[aria-label^="Reno —"]').first().click();
    const cards = page.locator('[role="button"][aria-label$="visit"], [role="button"][aria-label$="visits"]');
    await expect(cards.first()).toBeVisible();
    const n = await cards.count();
    expect(n).toBeGreaterThanOrEqual(1);
    await shot(page, info, 'map-city');
    await checkAll(Array.from({ length: n }, (_, i): [string, () => Promise<void>] => [`place card ${i}`, async () => {
      const card = cards.nth(i);
      await card.scrollIntoViewIfNeeded();
      await expectMaxLines(card.locator('p').nth(1), 1);
      await expectNotClipped(card.locator('p').first(), { allowEllipsis: true });
    }]));
    await expectNoHorizontalOverflow(page, { ignore: ['.leaflet-container', '.maplibregl-map'] });
  });
});

// Owner: "Does the Map really need that top row? Put the globe right at the top",
// and "the globe's info text is too big, it fills the page".
test.describe('Map top edge and globe credits @phone', () => {
  test.beforeEach(async ({ page }) => {
    await openStress(page);
    await goViaNav(page, 'Map');
    await expect(page.getByText('Visited cities')).toBeVisible();
  });

  // Map redesign (2026-12, owner: "a search bar normally goes at the very top"): still no app
  // top bar; the first row is the find-a-place line with Day route beside it, then the globe.
  test('search line on top with Day route beside it, then the globe', async ({ page }) => {
    await expect(page.getByTestId('mobile-top-bar')).toHaveCount(0);
    await expect(page.getByText(/^\d+ cit(y|ies) · \d+ countr(y|ies)$/)).toHaveCount(0);
    // The demo strip slides back down after the drawer closes; measure once it has landed.
    await expect.poll(async () => Math.round((await page.locator('.nav-demo-strip').boundingBox())!.y)).toBe(0);
    const strip = (await page.locator('.nav-demo-strip').boundingBox())!;
    const row = (await page.getByTestId('map-top-row').boundingBox())!;
    const search = (await page.getByTestId('world-place-search').boundingBox())!;
    const frame = (await page.getByTestId('map-frame').boundingBox())!;
    // The demo strip is demo chrome; the test browser has no notch, so the safe area is 0.
    expect(row.y - (strip.y + strip.height)).toBeLessThanOrEqual(8);
    expect(search.y + search.height).toBeLessThanOrEqual(frame.y);
    const route = page.getByTestId('map-top-row').getByRole('button', { name: 'Day route' });
    await expect(route).toBeVisible();
    const r = (await route.boundingBox())!;
    expect(r.y + r.height).toBeLessThanOrEqual(frame.y);
    expect(r.height).toBeGreaterThanOrEqual(44);
    expect(search.height).toBeGreaterThanOrEqual(44);
  });

  test('expanded credits are a small box in their corner, links work, the toggle is a 44px target', async ({ page }) => {
    const toggle = page.locator('.maplibregl-ctrl-attrib-button');
    await expect(toggle).toBeVisible({ timeout: 15_000 });
    const t = (await toggle.boundingBox())!;
    // 44px hit area around the small (i): a tap 18px off its centre still lands on it.
    const hitsToggle = await page.evaluate(({ x, y }) => {
      const el = document.elementFromPoint(x, y);
      return !!el?.closest('.maplibregl-ctrl-attrib-button');
    }, { x: t.x + t.width / 2 - 18, y: t.y + t.height / 2 });
    expect(hitsToggle).toBe(true);
    await toggle.focus();
    await page.keyboard.press('Enter');
    const box = page.locator('.maplibregl-ctrl-attrib');
    await expect(box).toHaveAttribute('open', '');
    const link = box.getByRole('link', { name: 'OpenStreetMap' });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute('href', /openstreetmap\.org/);
    const vp = page.viewportSize()!;
    const b = (await box.boundingBox())!;
    expect(b.width).toBeLessThanOrEqual(vp.width * 0.6);
    expect(b.height).toBeLessThanOrEqual(vp.height * 0.3);
    // Hugs the right edge of the frame, where the (i) lives.
    const frame = (await page.getByTestId('map-frame').boundingBox())!;
    expect(frame.x + frame.width - (b.x + b.width)).toBeLessThanOrEqual(24);
    const fontPx = await box.locator('.maplibregl-ctrl-attrib-inner').evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    expect(fontPx).toBeLessThanOrEqual(13);
  });
});

// pm audit #28: with the tile host blocked (or no WebGL) the world frame was a
// 400-700px blank void with only the replay button. It now collapses, so the
// visited-cities list moves up under the search line.
test.describe('Map world when the globe cannot draw @phone', () => {
  test('a blocked tile host collapses the globe frame and the list moves up', async ({ page }) => {
    await page.route(/tiles\.openfreemap\.org/, (route) => route.abort());
    await openStress(page);
    await goViaNav(page, 'Map');
    await expect(page.getByText('Visited cities')).toBeVisible();
    await expect.poll(async () => (await page.getByTestId('map-frame').boundingBox())?.height ?? 0, { timeout: 15_000 }).toBe(0);
    await expect(page.getByTestId('globe-canvas')).toHaveCount(0);
    await expect(page.getByTestId('globe-journey-button')).toHaveCount(0);
    await expect(page.getByText('Map preview failed to load')).toHaveCount(0);
    const search = (await page.getByTestId('world-place-search').boundingBox())!;
    const heading = (await page.getByText('Visited cities').boundingBox())!;
    expect(heading.y - (search.y + search.height)).toBeLessThanOrEqual(48);
  });
});

// Map redesign (2026-12, owner: "the stamps are way too crude"; "everything under the globe takes
// space and doesn't explain itself"): the separate stamp shelf is gone; every city row carries
// its own engraved stamp and says how often and since when.
test.describe('Map visited cities with stamps @phone', () => {
  test.beforeEach(async ({ page }) => {
    await openStress(page);
    await goViaNav(page, 'Map');
    await expect(page.getByText('Visited cities')).toBeVisible();
  });

  test('one section, normal heading size; each city row has a perforated stamp with a postmark; tap opens the city', async ({ page }) => {
    await expect(page.getByTestId('travel-strip')).toHaveCount(0);
    expect(await page.getByText('Visited cities').evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBeLessThanOrEqual(17);
    const row = page.locator('[aria-label^="New York —"]');
    const stamp = row.getByTestId('collectible-stamp');
    await expect(stamp).toHaveAttribute('data-stamp-style', 'a');
    await expect(stamp.locator('[data-part="perforation"]')).toHaveCount(1);
    await expect(stamp.locator('[data-part="postmark"]')).toHaveCount(1);
    await expect(stamp.locator('[data-art="new-york"]')).toHaveCount(1);
    await expect(row.getByTestId('city-first-visit')).toContainText(/Since/);
    await expectNoHorizontalOverflow(page, { ignore: ['.leaflet-container', '.maplibregl-map'] });
    await row.click();
    await expect(page.getByTestId('places-heading-row')).toBeVisible();
  });
});
