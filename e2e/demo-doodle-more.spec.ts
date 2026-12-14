import { test, expect, type Page } from '@playwright/test';

// The hand-drawn (doodle) marks on the surfaces that used to be plain CSS:
// progress ring and bars, calendar event outlines, heatmap cells and the
// section rules. 390px phone viewport; nothing may overflow sideways.
test.use({ viewport: { width: 390, height: 844 } });

async function openDemo(page: Page) {
  await page.goto('/demo-app');
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
}

async function goViaDrawer(page: Page, name: string) {
  const btn = page.getByRole('button', { name: 'Open menu' });
  await btn.focus();
  await page.keyboard.press('Enter');
  await page.getByRole('dialog').getByRole('button', { name: new RegExp(`^${name}`) }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

async function noHorizontalOverflow(page: Page) {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(over).toBeLessThanOrEqual(0);
}

test.describe('more doodles', () => {
  test('Recap: hand-drawn progress bar and section rules', async ({ page }) => {
    await openDemo(page);
    const recap = page.getByTestId('today-mode-recap');
    if ((await recap.getAttribute('aria-selected')) !== 'true') await recap.click();
    await expect(page.getByTestId('recap-stream').first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('doodle-bar').first()).toBeAttached();
    await expect(page.getByTestId('doodle-bar').first()).toHaveAttribute('aria-hidden', 'true');
    expect(await page.getByTestId('doodle-divider').count()).toBeGreaterThan(0);
    await noHorizontalOverflow(page);
  });

  test('Plan (Tasks): progress bars are doodled', async ({ page }) => {
    await openDemo(page);
    await page.getByText('Tasks', { exact: true }).filter({ visible: true }).first().click();
    await expect(page.getByTestId('doodle-bar').first()).toBeAttached({ timeout: 10_000 });
    await noHorizontalOverflow(page);
  });

  test('Upcoming: fits at 390px; any habit check-in ring is a wobbly doodle ring', async ({ page }) => {
    await openDemo(page);
    await goViaDrawer(page, 'Upcoming');
    // The demo has no habit deadlines, so the ring (CompactHabitCard) is covered
    // by the unit test; here only assert it is the doodle ring if one is shown.
    const ring = page.getByTestId('checkin-ring').first();
    if (await ring.count()) {
      await expect(ring).toHaveAttribute('aria-hidden', 'true');
      await expect(page.getByTestId('checkin-ring-fill').first()).toHaveAttribute('pathLength', '100');
    }
    await noHorizontalOverflow(page);
  });

  test('Calendar Week: event blocks carry the doodle outline', async ({ page }) => {
    await openDemo(page);
    await goViaDrawer(page, 'Calendar');
    await page.getByRole('tab', { name: 'Week' }).click();
    await expect(page.getByTestId('doodle-wobble-defs')).toBeAttached();
    await noHorizontalOverflow(page);
  });

  test('Calendar Year: day blobs are drawn', async ({ page }) => {
    await openDemo(page);
    await goViaDrawer(page, 'Calendar');
    await page.getByRole('tab', { name: 'Year' }).click();
    await expect(page.getByTestId('doodle-blob').first()).toBeAttached({ timeout: 10_000 });
    await noHorizontalOverflow(page);
  });

  test('Profile: heatmap cells are hand-hatched', async ({ page }) => {
    await openDemo(page);
    await page.getByRole('button', { name: 'Open menu' }).focus();
    await page.keyboard.press('Enter');
    await page.getByRole('dialog').getByRole('button', { name: 'Demo User' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    const cells = page.getByTestId('life-heatmap-cell');
    await cells.first().scrollIntoViewIfNeeded();
    expect(await cells.count()).toBe(26 * 7);
    await expect(cells.first().getByTestId('doodle-heat-cell')).toHaveAttribute('aria-hidden', 'true');
    await noHorizontalOverflow(page);
  });
});
