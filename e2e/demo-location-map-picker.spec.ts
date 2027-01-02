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
  await card.getByTestId('recap-sticker').click();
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

// The place picker sheet on a phone: its last row must be reachable in full,
// above the "Use my location" / "Choose on map" footer, not left under it.
test('the last row of the place picker is fully visible above its footer', async ({ page }) => {
  await page.route(/(tile|basemaps|openfreemap|arcgisonline|cartocdn|openstreetmap)/, (r) => r.abort());
  await page.goto('/demo-app');
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
  await switchToRecap(page);
  await page.getByTestId('recap-entry').filter({ hasText: 'cathedral steps' }).first().getByTestId('recap-sticker').click();
  await page.getByTestId('edit-place-chip').click();
  await page.getByRole('button', { name: 'Search for another place' }).click();
  const sheet = page.getByRole('dialog', { name: 'Choose a place' });
  const rows = sheet.getByTestId('place-saved-suggestions').getByRole('button');
  await expect(rows.first()).toBeVisible();
  const last = rows.last();
  await last.scrollIntoViewIfNeeded();
  const footer = (await sheet.getByRole('button', { name: 'Use my location' }).boundingBox())!;
  const row = (await last.boundingBox())!;
  expect(row.y + row.height).toBeLessThanOrEqual(footer.y);
  // Nothing sits on top of the row's bottom edge.
  const topAtEdge = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('button')?.textContent ?? '', { x: row.x + row.width / 2, y: row.y + row.height - 3 });
  expect(topAtEdge).toBe(await last.textContent());
});
