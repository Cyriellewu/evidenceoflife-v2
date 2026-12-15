import { writeFileSync } from 'node:fs';
import { test, expect, type Page } from '@playwright/test';
import { switchToRecap } from './support/phone';

// The journal postcard is drawn on a canvas in the browser from the moment the
// page already has: no model, no new network call besides loading the photo.
test.use({ viewport: { width: 390, height: 844 } });

const SHOTS = process.env.POSTCARD_SHOTS_DIR;

async function openRecap(page: Page) {
  await page.goto('/demo-app');
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
  await switchToRecap(page);
}

async function exportCanvas(page: Page, name: string) {
  if (!SHOTS) return;
  const url = await page.getByTestId('postcard-canvas').evaluate((c) => (c as HTMLCanvasElement).toDataURL('image/png'));
  writeFileSync(`${SHOTS}/${name}`, Buffer.from(url.split(',')[1], 'base64'));
}

test('a keepsake moment opens a 3:4 postcard with Save', async ({ page }) => {
  await openRecap(page);
  const open = page.locator('[data-kind="sticker"]').getByTestId('postcard-open');
  await open.scrollIntoViewIfNeeded();
  await open.click();
  const canvas = page.getByTestId('postcard-canvas');
  await expect(canvas).toHaveAttribute('data-state', 'ready', { timeout: 20_000 });
  const size = await canvas.evaluate((c) => ({ w: (c as HTMLCanvasElement).width, h: (c as HTMLCanvasElement).height }));
  expect(size.w * 4).toBe(size.h * 3);
  const box = (await canvas.boundingBox())!;
  expect(Math.abs(box.width / box.height - 0.75)).toBeLessThan(0.02);
  const save = page.getByTestId('postcard-save');
  await expect(save).toBeEnabled();
  const download = page.waitForEvent('download');
  await save.click();
  expect((await download).suggestedFilename()).toMatch(/^postcard-.*\.png$/);
  await page.screenshot({ path: SHOTS ? `${SHOTS}/postcard-sheet-390-${await page.evaluate(() => (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'))}.png` : undefined });
  await exportCanvas(page, 'postcard-export-keepsake.png');
});

test('a plain photo moment makes a postcard too', async ({ page }) => {
  await openRecap(page);
  const open = page.locator('[data-kind="photo"], [data-testid="recap-collage"]:not([data-kind="sticker"])').getByTestId('postcard-open').first();
  await open.scrollIntoViewIfNeeded();
  await open.click();
  await expect(page.getByTestId('postcard-canvas')).toHaveAttribute('data-state', 'ready', { timeout: 20_000 });
  await exportCanvas(page, 'postcard-export-plain.png');
});

test('a keepsake can switch to the enamel badge and still save', async ({ page }) => {
  await openRecap(page);
  const open = page.locator('[data-kind="sticker"]').getByTestId('postcard-open');
  await open.scrollIntoViewIfNeeded();
  await open.click();
  const canvas = page.getByTestId('postcard-canvas');
  await expect(canvas).toHaveAttribute('data-state', 'ready', { timeout: 20_000 });
  await page.getByTestId('postcard-template-badge').click();
  await expect(canvas).toHaveAttribute('data-template', 'enamel-badge');
  await expect(canvas).toHaveAttribute('data-state', 'ready', { timeout: 20_000 });
  await expect(canvas).toBeVisible();
  const save = page.getByTestId('postcard-save');
  await expect(save).toBeEnabled();
  const download = page.waitForEvent('download');
  await save.click();
  expect((await download).suggestedFilename()).toMatch(/^badge-.*\.png$/);
  await exportCanvas(page, 'badge-export-keepsake.png');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/badge-sheet-390-${await page.evaluate(() => (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'))}.png` });
});

test('a plain photo has no badge option', async ({ page }) => {
  await openRecap(page);
  const open = page.locator('[data-kind="photo"], [data-testid="recap-collage"]:not([data-kind="sticker"])').getByTestId('postcard-open').first();
  await open.scrollIntoViewIfNeeded();
  await open.click();
  await expect(page.getByTestId('postcard-canvas')).toHaveAttribute('data-state', 'ready', { timeout: 20_000 });
  await expect(page.getByTestId('postcard-template-badge')).toHaveCount(0);
  await expect(page.getByTestId('postcard-canvas')).toHaveAttribute('data-template', 'paper-riso');
});

test.describe('dark', () => {
  test.use({ colorScheme: 'dark' });
  test('the sheet in dark mode', async ({ page }) => {
    await openRecap(page);
    const open = page.locator('[data-kind="sticker"]').getByTestId('postcard-open');
    await open.scrollIntoViewIfNeeded();
    await open.click();
    await expect(page.getByTestId('postcard-canvas')).toHaveAttribute('data-state', 'ready', { timeout: 20_000 });
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/postcard-sheet-390-dark.png` });
    await page.getByTestId('postcard-template-badge').click();
    await expect(page.getByTestId('postcard-canvas')).toHaveAttribute('data-template', 'enamel-badge');
    await expect(page.getByTestId('postcard-canvas')).toHaveAttribute('data-state', 'ready', { timeout: 20_000 });
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/badge-sheet-390-dark.png` });
  });
});
