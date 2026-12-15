import { test, expect } from '@playwright/test';
import { switchToRecap } from './support/phone';

// Choose on map: pick a place by dragging a free map, on the backend-free /demo-app.
test.use({ viewport: { width: 390, height: 844 } });

test('Choose on map saves the place under the pin onto the moment', async ({ page }) => {
  // The tile hosts are not needed to prove the flow; keep the run offline-safe.
  await page.route(/(tile|basemaps|openfreemap|arcgisonline|cartocdn|openstreetmap)/, (r) => r.abort());
  await page.goto('/demo-app');
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });

  await switchToRecap(page);
  const card = page.getByTestId('recap-entry').filter({ hasText: 'cathedral steps' }).first();
  await card.getByTestId('recap-header-icon').getByText('📸', { exact: true }).click();
  await expect(page.getByTestId('moment-edit-text')).toBeVisible();

  await page.getByTestId('edit-place-chip').click();
  await page.getByRole('button', { name: 'Search for another place' }).click();
  await page.getByTestId('place-choose-on-map').click();

  const picker = page.getByTestId('location-map-picker');
  await expect(picker).toBeVisible();
  await expect(picker.getByTestId('location-map-canvas')).toBeVisible();
  // Demo never geocodes: the label is the coordinates.
  await expect(picker.getByTestId('location-map-label')).toContainText('°');
  await page.screenshot({ path: '/tmp/claude-0/s/842031461968/scratchpad/claude-location-map-picker-after.png' });

  const coords = (await picker.getByTestId('location-map-label').textContent())!.trim();
  await picker.getByRole('button', { name: 'Use this place' }).click();

  await expect(page.getByTestId('location-map-picker')).toHaveCount(0);
  await expect(page.getByText(coords).filter({ visible: true }).first()).toBeVisible();
});
