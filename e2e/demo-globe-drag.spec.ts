import { test, expect, type Page, type Locator } from '@playwright/test';

// The Map tab's globe must turn when dragged. A stop() call on
// mousedown/touchstart used to cancel the drag before it began.
async function openGlobe(page: Page, mobile: boolean) {
  await page.goto('/demo-app');
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
  if (mobile) {
    await page.getByRole('button', { name: 'Open menu' }).focus();
    await page.keyboard.press('Enter');
    await page.getByRole('dialog').getByRole('button', { name: /^Map/ }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  } else {
    await page.getByRole('button', { name: /^Map/ }).filter({ visible: true }).first().click();
  }
}

async function centerLng(globe: Locator) {
  return Number((await globe.getAttribute('data-center'))!.split(',')[0]);
}

for (const [label, mobile] of [['phone 390x844 touch', true], ['desktop 1280x800 mouse', false]] as const) {
  test.describe(label, () => {
    test.use(mobile
      ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'no-preference' }
      : { viewport: { width: 1280, height: 800 }, reducedMotion: 'no-preference' });

    test.setTimeout(60_000);
    test('dragging the globe turns it, even while it auto-spins', async ({ page }) => {
      await openGlobe(page, mobile);
      const globe = page.getByRole('img', { name: 'Life Map globe' });
      const canvas = globe.locator('canvas');
      const hasGlobe = await canvas.waitFor({ timeout: 15_000 }).then(() => true, () => false);
      test.skip(!hasGlobe, 'no WebGL globe in this browser');
      // Wait until the idle spin is running (the centre drifts east on its own):
      // that is when a drag used to be swallowed.
      await expect(globe).toHaveAttribute('data-center', /,/, { timeout: 15_000 });
      const first = await centerLng(globe);
      await expect.poll(async () => (await centerLng(globe)) - first, { timeout: 15_000 }).toBeGreaterThan(1);
      const before = await centerLng(globe);

      const box = (await canvas.boundingBox())!;
      const y = box.y + box.height / 2;
      const x0 = box.x + box.width / 2 - 100;
      if (mobile) {
        const cdp = await page.context().newCDPSession(page);
        const pt = (x: number) => [{ x, y, id: 1 }];
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(x0) });
        for (let i = 1; i <= 10; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(x0 + i * 20) });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      } else {
        await page.mouse.move(x0, y);
        await page.mouse.down();
        for (let i = 1; i <= 10; i++) await page.mouse.move(x0 + i * 20, y);
        await page.mouse.up();
      }
      // Dragging right turns the globe west, against the spin.
      await expect.poll(async () => before - (await centerLng(globe)), { timeout: 5_000 }).toBeGreaterThan(5);
    });
  });
}
