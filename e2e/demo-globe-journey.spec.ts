import { test, expect } from '@playwright/test';

// The Life globe offers a "Replay journey" button when the demo's visits span 2+
// cities. Skips when the browser has no WebGL (the globe then falls back to a list).
test.use({ viewport: { width: 1280, height: 800 }, reducedMotion: 'no-preference' });
// A full replay is real time: up to 12 legs of ~1-1.5s plus dwell (~25s nominal), and the
// flight clock caps each frame at 100ms, so a software-GL CI runner at a few fps stretches it.
test.setTimeout(150_000);

test('replay journey plays and returns to the normal globe', async ({ page }) => {
  // Hermetic basemap: a flat sea-coloured style, so the test never depends on the tile host.
  await page.route('https://tiles.openfreemap.org/styles/*', (route) => route.fulfill({
    contentType: 'application/json',
    body: JSON.stringify({ version: 8, sources: {}, layers: [{ id: 'sea', type: 'background', paint: { 'background-color': '#2b3a4a' } }] }),
  }));
  await page.goto('/demo-app?fixture=stress');
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: /^Map/ }).filter({ visible: true }).first().click();
  const globe = page.getByRole('img', { name: 'Life Map globe' });
  const hasGlobe = await globe.locator('canvas').waitFor({ timeout: 15_000 }).then(() => true, () => false);
  test.skip(!hasGlobe, 'no WebGL globe in this browser');
  const replay = page.getByRole('button', { name: 'Replay journey' });
  await expect(replay).toBeVisible({ timeout: 15_000 });
  await replay.click();
  await expect(page.getByRole('button', { name: 'Stop journey' })).toBeVisible();
  // Touching the globe stops it.
  await globe.click({ position: { x: 40, y: 200 } });
  await expect(replay).toBeVisible();
  // A full replay ends on its own.
  await replay.click();
  await expect(page.getByRole('button', { name: 'Stop journey' })).toBeVisible();
  await expect(replay).toBeVisible({ timeout: 100_000 });
});
