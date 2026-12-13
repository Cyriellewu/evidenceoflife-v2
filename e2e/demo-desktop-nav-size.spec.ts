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
    expect(await label.evaluate(el => getComputedStyle(el).fontFamily)).toContain('LXGW WenKai TC');
    const strip = page.getByTestId('week-date-strip').filter({ visible: true }).first();
    const weekday = strip.getByText('Mon').first();
    expect(await weekday.evaluate(el => getComputedStyle(el).fontSize)).toBe('14px');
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
