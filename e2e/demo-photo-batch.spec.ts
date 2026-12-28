import { test, expect, type Page } from '@playwright/test';
import { switchToRecap } from './support/phone';

// Batch photo import on the backend-free /demo-app: several photos picked at
// once are offered as moments sorted by capture time, reviewed, then saved to
// local demo state. The photos are synthetic: a canvas JPEG with a hand-built
// EXIF block (DateTimeOriginal only), so nothing real is ever used.
test.use({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' });

/** Big-endian APP1 "Exif" segment holding only DateTimeOriginal. */
function exifSegment(dateTime: string): Buffer {
  const dt = Buffer.from(`${dateTime}\0`, 'ascii'); // 20 bytes
  const u16 = (n: number) => Buffer.from([n >> 8, n & 0xff]);
  const u32 = (n: number) => Buffer.from([(n >>> 24) & 0xff, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff]);
  // TIFF: header(8) | IFD0 (2 + 12 + 4 = 18) at 8 | Exif IFD (18) at 26 | value at 44
  const tiff = Buffer.concat([
    Buffer.from('MM'), u16(42), u32(8),
    u16(1), u16(0x8769), u16(4), u32(1), u32(26), u32(0),
    u16(1), u16(0x9003), u16(2), u32(dt.length), u32(44), u32(0),
    dt,
  ]);
  const body = Buffer.concat([Buffer.from('Exif\0\0', 'binary'), tiff]);
  return Buffer.concat([Buffer.from([0xff, 0xe1]), u16(body.length + 2), body]);
}

async function syntheticJpeg(page: Page, shade: string): Promise<Buffer> {
  const b64 = await page.evaluate((fill) => {
    const c = document.createElement('canvas');
    c.width = 120;
    c.height = 90;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, 120, 90);
    return c.toDataURL('image/jpeg', 0.8).split(',')[1];
  }, shade);
  return Buffer.from(b64, 'base64');
}

async function photo(page: Page, name: string, time: string, shade: string) {
  const jpeg = await syntheticJpeg(page, shade);
  // Splice the EXIF segment in right after SOI.
  const buffer = Buffer.concat([jpeg.subarray(0, 2), exifSegment(`2026:04:08 ${time}:00`), jpeg.subarray(2)]);
  return { name, mimeType: 'image/jpeg', buffer };
}

test('photos picked at once are sorted into moments and saved on their own times', async ({ page }) => {
  await page.goto('/demo-app');
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
  await switchToRecap(page);
  const files = [
    await photo(page, 'a.jpg', '11:02', '#9aa894'),
    await photo(page, 'b.jpg', '11:20', '#a3ad9b'),
    await photo(page, 'c.jpg', '15:40', '#8f98ad'),
  ];
  await page.getByTestId('composer-photo-input').setInputFiles(files);
  const hint = page.getByTestId('photo-batch-hint');
  await expect(hint).toContainText('2 moments');
  await hint.getByTestId('photo-batch-sort').click();

  const sheet = page.getByTestId('photo-batch-sheet');
  await expect(sheet.getByTestId('batch-group')).toHaveCount(2);
  await expect(sheet.getByTestId('batch-group-time')).toHaveText(['11:02', '15:40']);
  // "About today" is one small text action; it splits locally in the demo (no network) and only fills the lines.
  await sheet.getByTestId('about-today-open').click();
  await sheet.getByTestId('about-today-text').fill('Reading at the library, then a walk in the park');
  await sheet.getByTestId('about-today-split').click();
  await expect(sheet.getByTestId('batch-caption').nth(1)).toHaveValue('a walk in the park');
  await sheet.getByTestId('batch-caption').first().fill('Library morning');
  await sheet.getByTestId('batch-save').click();
  await expect(sheet).toHaveCount(0, { timeout: 15_000 });

  // The composer is empty again and the moment is on the Recap at its photo time.
  await expect(hint).toHaveCount(0);
  await expect(page.getByText('Library morning')).toBeVisible();
});
