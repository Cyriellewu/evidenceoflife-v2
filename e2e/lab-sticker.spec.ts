import { test, expect, type Page } from '@playwright/test';

// Sticker lab prototype (/lab/sticker). The real model is never downloaded in
// CI: a dev-only window hook replaces the segmentation call with a mock that
// "finds" two ellipses, so the outline + preview + download flow is exercised.
test.use({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' });

const SHOTS = process.env.STICKER_SHOT;

async function installMock(page: Page, opts: { fail?: boolean } = {}) {
  await page.addInitScript((fail) => {
    window.__EOL_STICKER_SEGMENT__ = async ({ imageUrl, onProgress }) => {
      onProgress?.({ phase: 'downloading-model', percent: 40 });
      if (fail) throw new Error('Could not load or run the cut-out model. Check your connection (it downloads once, then is cached) and try again.');
      const img = new Image();
      img.src = imageUrl;
      await img.decode();
      const { width, height } = img;
      const alpha = new Uint8ClampedArray(width * height);
      const ell = (cx: number, cy: number, rx: number, ry: number) => {
        for (let y = 0; y < height; y++)
          for (let x = 0; x < width; x++)
            if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) alpha[y * width + x] = 255;
      };
      ell(width * 0.32, height * 0.5, width * 0.2, height * 0.34);
      ell(width * 0.78, height * 0.7, width * 0.1, height * 0.12);
      return { width, height, alpha };
    };
  }, !!opts.fail);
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
    ctx.fillRect(40, 30, 80, 120);
    ctx.fillStyle = '#b5543a';
    ctx.fillRect(170, 100, 40, 40);
    return c.toDataURL('image/png').split(',')[1];
  });
  return Buffer.from(b64, 'base64');
}

test('photo -> cut out -> outlined preview -> download', async ({ page }) => {
  await installMock(page);
  await page.goto('/lab/sticker');
  await expect(page.getByRole('heading', { name: 'Sticker lab' })).toBeVisible({ timeout: 20_000 });
  const png = await syntheticPng(page);
  await page.getByTestId('sticker-file').setInputFiles({ name: 'milk.png', mimeType: 'image/png', buffer: png });

  const preview = page.getByTestId('sticker-preview');
  await expect(preview).toBeVisible({ timeout: 20_000 });
  const download = page.getByRole('button', { name: 'Download PNG' });
  await expect(download).toBeVisible();
  await expect(page.getByText(/2 objects found/)).toBeVisible();

  // The preview is larger than the photo: the outline margin was added around the cutout.
  const size = await preview.evaluate((c: HTMLCanvasElement) => ({ w: c.width, h: c.height }));
  expect(size.w).toBeGreaterThan(240);
  expect(size.h).toBeGreaterThan(180);

  // The canvas holds opaque white border pixels (the die-cut edge) and transparent corners.
  const stats = await preview.evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let white = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] > 250 && d[i + 1] > 250 && d[i + 2] > 250 && d[i + 3] > 250) white++;
    return { white, corner: d[3] };
  });
  expect(stats.white).toBeGreaterThan(200);
  expect(stats.corner).toBe(0);

  if (SHOTS) await page.screenshot({ path: SHOTS });

  const [dl] = await Promise.all([page.waitForEvent('download'), download.click()]);
  expect(dl.suggestedFilename()).toBe('milk-sticker.png');

  // Tapping the second (ghost) object adds it; the hint stays and the preview redraws.
  const before = await preview.evaluate((c: HTMLCanvasElement) => c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data.reduce((a, b, i) => a + (i % 4 === 3 ? b : 0), 0));
  const box = (await preview.boundingBox())!;
  const margin = (size.w - 240) / 2;
  const scale = box.width / size.w;
  await page.mouse.click(box.x + (margin + 240 * 0.78) * scale, box.y + (margin + 180 * 0.7) * scale);
  await expect
    .poll(() => preview.evaluate((c: HTMLCanvasElement) => c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data.reduce((a, b, i) => a + (i % 4 === 3 ? b : 0), 0)))
    .toBeGreaterThan(before);
});

test('model failure shows a clear message', async ({ page }) => {
  await installMock(page, { fail: true });
  await page.goto('/lab/sticker');
  const png = await syntheticPng(page);
  await page.getByTestId('sticker-file').setInputFiles({ name: 'milk.png', mimeType: 'image/png', buffer: png });
  await expect(page.getByRole('alert')).toContainText('Could not load or run the cut-out model', { timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'Download PNG' })).toHaveCount(0);
});
