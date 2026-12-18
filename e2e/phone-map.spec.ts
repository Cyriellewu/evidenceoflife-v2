import { test, expect } from '@playwright/test';
import { checkAll, expectMaxLines, expectNoHorizontalOverflow, expectNotClipped } from './support/layout';
import { goViaNav } from './support/phone';
import { openStress, shot } from './support/stress';

// Map list cards on the stress fixture: two nearby small towns (Reno and a
// South Lake Tahoe-like pair of places), a place with a very long name, and a
// city whose country is long ("United Arab Emirates").

// City cards are labelled "Name — N places"; the travel stamp strip under the
// globe has its own "Name, Mon YYYY" buttons, so selectors match the em dash.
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

  test('no top row: the globe frame starts right under the demo strip, Day route floats over it', async ({ page }) => {
    await expect(page.getByTestId('mobile-top-bar')).toHaveCount(0);
    await expect(page.getByText(/^\d+ cit(y|ies) · \d+ countr(y|ies)$/)).toHaveCount(0);
    const strip = (await page.locator('.nav-demo-strip').boundingBox())!;
    const frame = (await page.getByTestId('map-frame').boundingBox())!;
    // The demo strip is demo chrome; the test browser has no notch, so the safe area is 0.
    expect(frame.y - (strip.y + strip.height)).toBeLessThanOrEqual(8);
    const route = page.getByRole('button', { name: 'Day route' });
    await expect(route).toBeVisible();
    const r = (await route.boundingBox())!;
    expect(r.y).toBeGreaterThanOrEqual(frame.y);
    expect(r.y + r.height).toBeLessThanOrEqual(frame.y + frame.height);
    expect(r.height).toBeGreaterThanOrEqual(44);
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

// Owner: "Travel stamps / Visited cities headings are very big; the stamps are ugly,
// nobody would want to collect them, and there is no animation."
test.describe('Map travel stamps shelf @phone', () => {
  test.beforeEach(async ({ page }) => {
    await openStress(page);
    await goViaNav(page, 'Map');
    await expect(page.getByText('Visited cities')).toBeVisible();
  });

  test('headings are the normal section size; stamps are perforated with a postmark; tap turns one over', async ({ page }) => {
    const strip = page.getByTestId('travel-strip');
    await expect(strip).toBeVisible();
    for (const h of [strip.locator('h3'), page.getByText('Visited cities')]) {
      expect(await h.evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBeLessThanOrEqual(17);
    }
    const first = strip.getByTestId('collectible-stamp').first();
    await expect(first).toHaveAttribute('data-stamp-style', 'a');
    await expect(first.locator('[data-part="perforation"]')).toHaveCount(1);
    await expect(first.locator('[data-part="postmark"]')).toHaveCount(1);
    await expect(strip.getByTestId('travel-strip-slot').first()).toBeAttached();
    await expectNoHorizontalOverflow(page, { ignore: ['.leaflet-container', '.maplibregl-map', '[data-testid="travel-strip-row"]'] });

    const item = strip.getByTestId('travel-strip-item').first();
    await item.click();
    await expect(item).toHaveAttribute('aria-pressed', 'true');
    await expect(item.getByTestId('stamp-back')).toContainText(/visit/);
    // Still on the world view: turning a stamp over does not leave the shelf.
    await expect(page.getByText('Visited cities')).toBeVisible();
  });
});
