import { test, expect, type Page } from '@playwright/test';

// Recap composer polish on the backend-free /demo-app at a phone viewport.
test.use({ viewport: { width: 390, height: 844 } });

async function openRecap(page: Page) {
  await page.goto('/demo-app');
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
  const recap = page.getByTestId('today-mode-recap');
  if ((await recap.getAttribute('aria-selected')) !== 'true') await recap.click();
  await expect(recap).toHaveAttribute('aria-selected', 'true');
}

test.describe('recap composer (390x844)', () => {
  test('the + button is present and opens the add menu', async ({ page }) => {
    await openRecap(page);
    const plus = page.getByRole('button', { name: 'Add', exact: true });
    await expect(plus).toBeVisible();
    await plus.click();
    await expect(page.getByText('Photo', { exact: true })).toBeVisible();
  });

  test('the view switcher is hidden while typing and returns after', async ({ page }) => {
    await openRecap(page);
    const dock = page.getByTestId('today-switcher-dock');
    await expect(dock).toHaveAttribute('data-state', 'expanded');
    await page.getByPlaceholder('What happened?').click();
    await expect(dock).toHaveAttribute('data-state', 'hidden');
    await expect(dock).toHaveCSS('opacity', '0');
    await page.getByPlaceholder('What happened?').blur();
    await expect(dock).not.toHaveAttribute('data-state', 'hidden');
  });

  test('tapping a photo opens the viewer without focusing the composer', async ({ page }) => {
    await openRecap(page);
    const thumb = page.getByTestId('photo-thumb').first();
    await thumb.scrollIntoViewIfNeeded();
    await thumb.locator('img').first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    const focusedTag = await page.evaluate(() => document.activeElement?.tagName ?? '');
    expect(['TEXTAREA', 'INPUT']).not.toContain(focusedTag);
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    const afterTag = await page.evaluate(() => document.activeElement?.tagName ?? '');
    expect(['TEXTAREA', 'INPUT']).not.toContain(afterTag);
  });
});

test.describe('Today dock collapse (390x844)', () => {
  test('scrolling down collapses to the pill on the composer row and stays collapsed', async ({ page }) => {
    await openRecap(page);
    const dock = page.getByTestId('today-switcher-dock');
    await expect(dock).toHaveAttribute('data-state', 'expanded');
    await page.mouse.move(200, 400);
    for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, 200); await page.waitForTimeout(120); }
    await expect(dock).toHaveAttribute('data-state', 'collapsed');
    // Idle (finger lifted / momentum ended): still collapsed.
    await page.waitForTimeout(1200);
    await expect(dock).toHaveAttribute('data-state', 'collapsed');
    // Same row: the pill and the composer share the bottom edge.
    const chip = await page.getByTestId('today-switcher-chip').boundingBox();
    const box = await page.getByTestId('composer-box').boundingBox();
    expect(chip && box).toBeTruthy();
    expect(Math.abs((chip!.y + chip!.height) - (box!.y + box!.height))).toBeLessThanOrEqual(2);
    expect(chip!.x + chip!.width).toBeLessThanOrEqual(box!.x);
    // A real upward scroll brings the tabs back.
    for (let i = 0; i < 3; i++) { await page.mouse.wheel(0, -200); await page.waitForTimeout(120); }
    await expect(dock).toHaveAttribute('data-state', 'expanded');
  });
});
