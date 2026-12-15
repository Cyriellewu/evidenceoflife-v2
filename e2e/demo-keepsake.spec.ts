import { test, expect, type Page } from '@playwright/test';
import { switchToRecap } from './support/phone';

// Keep (keepsakes) on the backend-free /demo-app. The real model is never
// downloaded in CI: a dev-only window hook stands in for segmentation (same
// mock as e2e/lab-sticker.spec.ts) and Hugging Face is blocked outright.
test.use({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' });

async function installMock(page: Page) {
  await page.route('**/huggingface.co/**', (r) => r.abort());
  await page.addInitScript(() => {
    window.localStorage.setItem('eol-keepsake-model-ok', '1');
    window.__EOL_STICKER_SEGMENT__ = async ({ imageUrl }) => {
      const img = new Image();
      img.src = imageUrl;
      await img.decode();
      const { width, height } = img;
      const alpha = new Uint8ClampedArray(width * height);
      for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++)
          if (((x - width * 0.5) / (width * 0.3)) ** 2 + ((y - height * 0.5) / (height * 0.34)) ** 2 <= 1) alpha[y * width + x] = 255;
      return { width, height, alpha };
    };
  });
}

async function syntheticPng(page: Page): Promise<Buffer> {
  const b64 = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 240;
    c.height = 180;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#8a7f6a';
    ctx.fillRect(0, 0, 240, 180);
    ctx.fillStyle = '#e8e2d0';
    ctx.fillRect(70, 40, 100, 100);
    return c.toDataURL('image/png').split(',')[1];
  });
  return Buffer.from(b64, 'base64');
}

test('the demo shows one keepsake sticker with a postmark in the Recap', async ({ page }) => {
  await installMock(page);
  await page.goto('/demo-app');
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
  await switchToRecap(page);
  const sticker = page.locator('[data-kind="sticker"]');
  await expect(sticker).toHaveCount(1);
  await expect(sticker.getByTestId('keepsake-postmark')).toContainText('Joe Coffee');
});

test('Cut out on the attached photo turns it into a keepsake on today', async ({ page }) => {
  await installMock(page);
  await page.goto('/demo-app');
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
  await switchToRecap(page);
  await expect(page.getByTestId('keepsake-cut')).toHaveCount(0);
  const png = await syntheticPng(page);
  await page.getByTestId('composer-photo-input').setInputFiles({ name: 'cup.png', mimeType: 'image/png', buffer: png });
  await page.getByTestId('keepsake-cut').click();
  await expect(page.locator('img[src^="data:image/webp"]').first()).toBeVisible({ timeout: 20_000 });
  await page.getByPlaceholder('What happened?').fill('Cup from the corner cafe');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.locator('[data-kind="sticker"]')).toHaveCount(2, { timeout: 10_000 });
});

test('Send before the cut-out is done: the moment is saved as a photo, then becomes a sticker in place', async ({ page }) => {
  await installMock(page);
  // Hold the (mock) cut-out until the test releases it, like a sleeping server.
  await page.addInitScript(() => {
    const inner = window.__EOL_STICKER_SEGMENT__!;
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    (window as unknown as { __releaseCutout: () => void }).__releaseCutout = release;
    window.__EOL_STICKER_SEGMENT__ = async (req) => { await gate; return inner(req); };
  });
  await page.goto('/demo-app');
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
  await switchToRecap(page);
  const png = await syntheticPng(page);
  await page.getByTestId('composer-photo-input').setInputFiles({ name: 'cup.png', mimeType: 'image/png', buffer: png });
  await page.getByTestId('keepsake-cut').click();
  await expect(page.getByTestId('photo-busy')).toContainText('Cutting out');
  await page.getByPlaceholder('What happened?').fill('Cup, sent while cutting out');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.locator('[data-kind="sticker"]')).toHaveCount(1); // still only the demo's own sticker
  await page.evaluate(() => (window as unknown as { __releaseCutout: () => void }).__releaseCutout());
  await expect(page.locator('[data-kind="sticker"]')).toHaveCount(2, { timeout: 20_000 });
});

test.describe('on an iPhone', () => {
  test.use({
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  });

  // The in-browser model crashed iPhone Safari (out of memory). On phones the
  // button is not offered and the model library is never fetched.
  test('Cut out is not offered and the model library never loads', async ({ page }) => {
    const modelRequests: string[] = [];
    page.on('request', (r) => { if (/huggingface|transformers|onnx/i.test(r.url())) modelRequests.push(r.url()); });
    await page.goto('/demo-app');
    await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
    await switchToRecap(page);
    const png = await syntheticPng(page);
    await page.getByTestId('composer-photo-input').setInputFiles({ name: 'cup.png', mimeType: 'image/png', buffer: png });
    await expect(page.locator('img[src^="data:image/png"]').first()).toBeVisible();
    await expect(page.getByTestId('keepsake-cut')).toHaveCount(0);
    expect(modelRequests).toEqual([]);
  });
});
