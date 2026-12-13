import { test, expect } from '@playwright/test';

// Hand-drawn doodle icons replace the native glyphs the app picks itself.
test.use({ viewport: { width: 390, height: 844 } });

test('recap draws app-owned icons as doodle svgs', async ({ page }) => {
  await page.goto('/demo-app');
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
  const recap = page.getByTestId('today-mode-recap');
  if ((await recap.getAttribute('aria-selected')) !== 'true') await recap.click();
  await expect(recap).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('doodle-emoji').first()).toBeVisible();
  await page.screenshot({ path: '/tmp/claude-0/s/842031461968/scratchpad/doodle-emoji-recap-after.png' });
});
