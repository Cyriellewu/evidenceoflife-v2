import { test, expect } from '@playwright/test';

test.describe('desktop', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('expanded sidebar labels and week strip are the larger desktop size', async ({ page }) => {
    await page.goto('/demo-app');
    await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
    const expand = page.getByTitle('Expand sidebar');
    if (await expand.count()) await expand.first().click();
    const label = page.getByTestId('nav-label').filter({ visible: true }).first();
    await expect(label).toBeVisible();
    expect(await label.evaluate(el => getComputedStyle(el).fontSize)).toBe('20px');
    expect(await label.evaluate(el => getComputedStyle(el).fontFamily)).toContain('Source Serif 4');
    const strip = page.getByTestId('week-date-strip').filter({ visible: true }).first();
    const weekday = strip.getByText('Mon').first();
    expect(await weekday.evaluate(el => getComputedStyle(el).fontSize)).toBe('14px');
  });

  test('the full "Evidence of life" wordmark fits next to the bigger logo', async ({ page }) => {
    await page.goto('/demo-app');
    await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
    const expand = page.getByTitle('Expand sidebar');
    if (await expand.count()) await expand.first().click();
    const mark = page.getByTestId('sidenav-wordmark');
    await expect(mark).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    expect(await mark.evaluate(el => getComputedStyle(el).fontFamily)).toContain('Nanum Pen Script');
    // The sidebar animates open after Expand; check once it has finished widening.
    await expect.poll(() => mark.evaluate(el => el.clientWidth - el.scrollWidth), { timeout: 5_000 }).toBeGreaterThanOrEqual(0);
  });

  test('the Profile entry at the foot of the sidebar is fully on screen under the demo strip', async ({ page }) => {
    await page.goto('/demo-app');
    await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
    const footer = page.getByTestId('sidenav-footer');
    const box = await footer.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.y + box!.height).toBeLessThanOrEqual(900);
    await footer.getByRole('button').click();
    await expect(page.getByTestId('profile-collection')).toBeVisible();
  });
});

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('week strip keeps phone sizes and does not overflow at 390px', async ({ page }) => {
    await page.goto('/demo-app');
    await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
    const strip = page.getByTestId('week-date-strip').filter({ visible: true }).first();
    const weekday = strip.getByText('Mon').first();
    expect(await weekday.evaluate(el => getComputedStyle(el).fontSize)).toBe('13px');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await page.screenshot({ path: '/tmp/claude-0/s/842031461968/scratchpad/claude-desktop-sidebar-weekstrip-bigger-after.png' });
  });
});

test.describe('desktop sheet pages keep the sidebar', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  async function openDemo(page: import('@playwright/test').Page) {
    await page.goto('/demo-app');
    await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
    const expand = page.getByTitle('Expand sidebar');
    if (await expand.count()) await expand.first().click();
  }

  test('the rail lists only Day, Calendar and Map (plus the profile)', async ({ page }) => {
    await openDemo(page);
    const rail = page.getByRole('complementary');
    for (const name of ['Day', 'Calendar', 'Map']) {
      await expect(rail.getByRole('button', { name, exact: true })).toBeVisible();
    }
    for (const name of ['Upcoming', 'What to eat', 'Postmarks', 'Notes']) {
      await expect(rail.getByRole('button', { name, exact: true })).toHaveCount(0);
    }
  });

  test('Notes opens from the sticky note on Day as a page beside the sidebar, with Day selected', async ({ page }) => {
    await openDemo(page);
    const aside = page.getByRole('complementary');
    await page.getByTestId('day-sticky-note').click();
    await expect(page.getByRole('heading', { name: 'Notes' })).toBeVisible();
    await expect(aside.getByRole('button', { name: 'Day', exact: true })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  // Upcoming is an entry at the top of Plan; the rail keeps Day lit while it is open (What to eat is a card on the Recap).
  for (const name of ['Upcoming'] as const) {
    test(`${name} opens from Plan as a page beside the sidebar, with Day selected`, async ({ page }) => {
      await openDemo(page);
      await page.getByTestId('plan-shortcuts').getByRole('button', { name }).click();
      const aside = page.getByRole('complementary');
      await expect(aside).toBeVisible();
      await expect(aside.getByRole('button', { name: 'Day', exact: true })).toHaveAttribute('aria-current', 'page');
      await expect(page.getByTestId('plan-shortcuts')).toHaveCount(0);
      await expect(page.getByRole('dialog')).toHaveCount(0);
    });
  }

  // Map redesign (2026-12): the stamp strip merged into Visited cities; its "See all" is now "Stamp album".
  test('Postmarks opens from the Map stamp album link, with Map selected', async ({ page }) => {
    await openDemo(page);
    const aside = page.getByRole('complementary');
    await aside.getByRole('button', { name: 'Map', exact: true }).click();
    await page.getByRole('button', { name: 'Stamp album' }).click();
    await expect(aside.getByRole('button', { name: 'Map', exact: true })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    // One home each: the Map's page is travel only, no Keepsakes tab.
    await expect(page.getByRole('tab')).toHaveCount(0);
  });

  test('Collection opens from Profile on the keepsakes page, with Profile selected', async ({ page }) => {
    await openDemo(page);
    const aside = page.getByRole('complementary');
    await aside.getByRole('button', { name: 'Demo User' }).click();
    await page.getByTestId('profile-collection').click();
    await expect(page.getByTestId('postmark-album')).toBeVisible();
    await expect(page.getByRole('tab')).toHaveCount(0);
    await expect(aside.getByRole('button', { name: 'Demo User' })).toHaveAttribute('aria-current', 'true');
    await expect(aside.getByRole('button', { name: 'Map', exact: true })).not.toHaveAttribute('aria-current', 'page');
  });
});
