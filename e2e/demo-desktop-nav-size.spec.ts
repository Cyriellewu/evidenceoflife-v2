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

  for (const name of ['Notes', 'Upcoming', 'What to eat', 'Postmarks']) {
    test(`${name} opens as a page beside the sidebar, with its row selected`, async ({ page }) => {
      await page.goto('/demo-app');
      await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
      const expand = page.getByTitle('Expand sidebar');
      if (await expand.count()) await expand.first().click();
      await page.getByRole('complementary').getByRole('button', { name, exact: true }).click();
      const aside = page.getByRole('complementary');
      await expect(aside).toBeVisible();
      await expect(aside.getByRole('button', { name, exact: true })).toHaveAttribute('aria-current', 'true');
      await expect(page.getByRole('dialog')).toHaveCount(0);
    });
  }
});
