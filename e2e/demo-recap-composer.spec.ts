import { test, expect, type Page } from '@playwright/test';
import { switchToRecap } from './support/phone';

// Recap composer polish on the backend-free /demo-app at a phone viewport.
test.use({ viewport: { width: 390, height: 844 } });

async function openRecap(page: Page) {
  await page.goto('/demo-app');
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
  await switchToRecap(page);
  // Picking a pane folds the switcher back into its chip.
  await expect(page.getByTestId('today-switcher-dock')).toHaveAttribute('data-state', 'collapsed');
}

// The Tasks | Timeline | Recap switcher rests collapsed as one pill; tap it to open the full control.
async function expandDock(page: Page) {
  const dock = page.getByTestId('today-switcher-dock');
  await expect(dock).toHaveAttribute('data-state', 'collapsed');
  await page.getByTestId('today-switcher-chip').click();
  await expect(dock).toHaveAttribute('data-state', 'expanded');
  await page.waitForTimeout(350);
}

test.describe('recap composer (390x844)', () => {
  test('the + button is present and opens one inline row of options', async ({ page }) => {
    await openRecap(page);
    const plus = page.getByRole('button', { name: 'Add', exact: true });
    await expect(plus).toBeVisible();
    await plus.click();
    const row = page.getByTestId('composer-options');
    await expect(row.getByRole('button', { name: 'Photo' })).toBeVisible();
    await expect(row.getByRole('button', { name: 'Place' })).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('the view switcher is hidden while typing and returns after', async ({ page }) => {
    await openRecap(page);
    const dock = page.getByTestId('today-switcher-dock');
    await expect(dock).toHaveAttribute('data-state', 'collapsed');
    await page.getByPlaceholder('What happened?').click();
    await expect(dock).toHaveAttribute('data-state', 'hidden');
    await expect(dock).toHaveCSS('opacity', '0');
    await page.getByPlaceholder('What happened?').blur();
    await expect(dock).toHaveAttribute('data-state', 'collapsed');
    // Still the one pill after typing, and tapping it opens the full switcher.
    await expandDock(page);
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
  test('rests collapsed on the composer row; tap expands, scrolling down collapses, scrolling up does not expand', async ({ page }) => {
    await openRecap(page);
    const dock = page.getByTestId('today-switcher-dock');
    // Collapsed by default (even at the very top of the page).
    await expect(dock).toHaveAttribute('data-state', 'collapsed');
    // Same row: the pill and the composer share the bottom edge.
    // Switching to Recap slides the pane in; measure once it has settled.
    await page.waitForTimeout(800);
    const chip = await page.getByTestId('today-switcher-chip').boundingBox();
    const box = await page.getByTestId('composer-box').boundingBox();
    expect(chip && box).toBeTruthy();
    expect(Math.abs((chip!.y + chip!.height) - (box!.y + box!.height))).toBeLessThanOrEqual(2);
    expect(chip!.x + chip!.width).toBeLessThanOrEqual(box!.x);
    // Tapping the pill expands it; scrolling down folds it back.
    await expandDock(page);
    await page.mouse.move(200, 300);
    for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, 200); await page.waitForTimeout(120); }
    await expect(dock).toHaveAttribute('data-state', 'collapsed');
    // Idle (finger lifted / momentum ended): still collapsed.
    await page.waitForTimeout(1200);
    await expect(dock).toHaveAttribute('data-state', 'collapsed');
    // Scrolling back up, all the way to the top, does not bring the tabs back.
    for (let i = 0; i < 8; i++) { await page.mouse.wheel(0, -200); await page.waitForTimeout(120); }
    await expect(dock).toHaveAttribute('data-state', 'collapsed');
  });
});
