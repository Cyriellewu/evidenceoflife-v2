import { test, expect } from '@playwright/test';
import { checkAll, expectMaxLines, expectNoHorizontalOverflow, expectNotClipped } from './support/layout';
import { goViaDrawer } from './support/phone';
import { knownBug, openStress, shot } from './support/stress';

// Map list cards on the stress fixture: two nearby small towns (Reno and a
// South Lake Tahoe-like pair of places), a place with a very long name, and a
// city whose country is long ("United Arab Emirates").

test.describe('Map list @phone', () => {
  test.beforeEach(async ({ page }, info) => {
    await openStress(page);
    await goViaDrawer(page, 'Map');
    await expect(page.getByText('Visited cities')).toBeVisible();
    await expect(page.locator('[aria-label^="Dubai"]')).toBeVisible();
    await page.locator('[aria-label^="Dubai"]').scrollIntoViewIfNeeded();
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
    knownBug('City card meta "United Arab Emirates · 1 place" wraps to 2 lines on a phone (MapView city card caption has no truncate / nowrap).');
    const cards = page.locator(CITY_CARDS);
    const n = await cards.count();
    await checkAll(Array.from({ length: n }, (_, i): [string, () => Promise<void>] => [`city card ${i}`, async () => {
      const meta = cards.nth(i).locator('p').nth(1);
      await meta.scrollIntoViewIfNeeded();
      await expectMaxLines(meta, 1);
    }]));
  });

  test('two different nearby towns are not both named the same', async ({ page }) => {
    knownBug('Reno and a South Lake Tahoe-area cluster both get the label "Reno" (nearest-gazetteer fallback names clusters 60 km apart identically).');
    const names = await page.locator(CITY_CARDS)
      .evaluateAll((els) => els.map((e) => (e.getAttribute('aria-label') ?? '').split(' — ')[0]));
    expect(new Set(names).size, `duplicate city labels: ${names.join(', ')}`).toBe(names.length);
  });

  test('opened city: every place card meta line is a single line', async ({ page }, info) => {
    knownBug('Place card meta "Last visited Apr 8 · 1 visit · 14 photos" wraps to 2 lines on a phone (MapView place card caption has no truncate / nowrap).');
    await page.locator('[aria-label^="Reno"]').first().click();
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
