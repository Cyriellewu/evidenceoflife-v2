import { test, expect } from '@playwright/test';
import { switchToRecap } from './support/phone';

test.describe('demo doodles', () => {
  test('the week strip circles the demo day', async ({ page }) => {
    await page.goto('/demo-app');
    await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
    const circle = page.getByTestId('week-date-strip').getByTestId('doodle-circle');
    await expect(circle).toHaveCount(1);
    await expect(circle).toBeVisible();
  });

  test('the recap is a journal page: each time above its words, no hour ruler on a phone, no spine', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/demo-app');
    await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
    await switchToRecap(page);
    const stream = page.getByTestId('recap-stream').first();
    await expect(stream).toBeVisible({ timeout: 20_000 });
    await expect(stream.getByTestId('doodle-wavy-line')).toHaveCount(0);
    // Phone layout C writes each time above its words, so the hour ruler is desktop-only.
    await expect(stream.getByTestId('recap-ruler')).toHaveCount(0);
    await expect(stream.getByTestId('recap-time').first()).toBeVisible();
    const stickers = stream.getByTestId('recap-sticker');
    expect(await stickers.count()).toBeGreaterThan(0);
    await expect(stickers.first()).toBeVisible();
    // Every entry wears a sticker, never a plain dot.
    await expect(stream.getByTestId('doodle-node')).toHaveCount(0);
    // Photo cards carry washi tape (at most two) and never overflow the page.
    expect(await stream.getByTestId('recap-washi').count()).toBeLessThanOrEqual(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });

  test('phone Recap opens on the one stats line: no hour chart under it', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/demo-app');
    await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
    await switchToRecap(page);
    await expect(page.getByTestId('recap-stream').first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('recap-stats-line').first()).toHaveText(/^\d+ moments · (\d+h )?\d+m focused$/);
    await expect(page.getByTestId('recap-distribution')).toHaveCount(0);
  });

  test('desktop: the distribution chart is hand-drawn and sits above the recap stream', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/demo-app');
    await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
    await page.getByTestId('today-mode-toggle-recap').first().click();
    const stream = page.getByTestId('recap-stream').first();
    await expect(stream).toBeVisible({ timeout: 20_000 });
    const block = page.getByTestId('recap-distribution').first();
    await block.scrollIntoViewIfNeeded();
    await expect(block).toBeVisible();
    await expect(block.getByTestId('doodle-distribution')).toBeVisible();
    expect(await block.getByTestId('day-distribution-seg').count()).toBeGreaterThan(0);
    const streamBox = await stream.boundingBox();
    const blockBox = await block.boundingBox();
    expect(blockBox!.y + blockBox!.height).toBeLessThan(streamBox!.y + 1);
  });
  test('completing a task draws the tick, then the strike, then files it in an open Done group', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/demo-app');
    await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
    // The Tasks | Timeline | Recap switcher rests as one pill: tap it open first.
    await page.getByTestId('today-switcher-chip').click();
    await expect(page.getByTestId('today-switcher-dock')).toHaveAttribute('data-state', 'expanded');
    await page.waitForTimeout(350);
    await page.getByText('Tasks', { exact: true }).filter({ visible: true }).first().click();
    const row = page.locator('[draggable="true"]').filter({ hasText: 'Draft project notes' }).first();
    await row.getByTestId('doodle-checkbox').click();
    await expect(row.getByTestId('doodle-checkbox').getByTestId('doodle-check').locator('path')).toHaveClass(/doodle-tick/);
    await expect(row.getByTestId('doodle-strike')).toHaveClass(/doodle-strike-in/);
    // The finished task then lands in Done, which opens so it is seen arriving.
    const doneRow = page.locator('[draggable="true"]').filter({ hasText: 'Call home' }).first();
    await expect(doneRow).toBeVisible({ timeout: 6_000 });
    await expect(page.locator('[draggable="true"]').filter({ hasText: 'Draft project notes' }).first().getByTestId('doodle-strike')).toBeVisible();
  });
});
