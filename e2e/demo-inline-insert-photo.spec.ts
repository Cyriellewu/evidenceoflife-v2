import { test, expect } from '@playwright/test';
import { switchToRecap } from './support/phone';

// The inline "Fill in" composer in Recap can attach a photo, same as the main composer.
test.use({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' });

// 1x1 PNG, synthetic.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

test('inline Fill in composer attaches a photo and sends it with the moment', async ({ page }) => {
  await page.goto('/demo-app');
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });

  await switchToRecap(page);
  const fillIn = page.getByRole('button', { name: /Fill in/ }).first();
  await fillIn.scrollIntoViewIfNeeded();
  await fillIn.click({ force: true });

  const field = page.getByPlaceholder('What happened then?');
  await expect(field).toBeVisible();
  await page.getByTestId('inline-insert-file').setInputFiles({ name: 'synthetic.png', mimeType: 'image/png', buffer: PNG });
  // Scope to the composer: demo moments above already carry photos.
  const composer = field.locator('xpath=ancestor::*[.//*[@data-testid="inline-insert-photo"]][1]');
  await expect(composer.getByTestId('photo-thumb')).toHaveCount(1);

  const photoBtn = page.getByTestId('inline-insert-photo');
  const box = await photoBtn.boundingBox();
  expect(box!.width).toBeGreaterThanOrEqual(44);
  expect(box!.height).toBeGreaterThanOrEqual(44);

  await field.fill('Synthetic walk with a photo');
  await page.screenshot({ path: process.env.INLINE_SHOT ?? 'test-results/inline-insert-photo.png' });
  await page.getByRole('button', { name: 'Log', exact: true }).click();

  await expect(page.getByPlaceholder('What happened then?')).toHaveCount(0);
});
