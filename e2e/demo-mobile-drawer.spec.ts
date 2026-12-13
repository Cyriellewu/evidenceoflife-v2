import { test, expect, type CDPSession, type Page } from '@playwright/test';

// The menu button is hidden on phone (edge-swipe opens the drawer); keyboard users can still focus it.
async function openDrawer(page: import('@playwright/test').Page) {
  const btn = page.getByRole('button', { name: 'Open menu' });
  await btn.focus();
  await page.keyboard.press('Enter');
}

// Push-style mobile drawer on /demo-app (390x844): open, tap the sliver to
// close, and swipe left to close, using real touch input through CDP.
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

async function openDemo(page: Page) {
  await page.goto('/demo-app');
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
}

async function swipe(cdp: CDPSession, from: [number, number], to: [number, number], steps = 8) {
  const point = (x: number, y: number) => [{ x, y, id: 1 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point(...from) });
  for (let i = 1; i <= steps; i++) {
    const x = from[0] + ((to[0] - from[0]) * i) / steps;
    const y = from[1] + ((to[1] - from[1]) * i) / steps;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: point(x, y) });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

test.describe('push drawer (390x844)', () => {
  test('swiping left on the nav or the pushed card closes it; short drags and vertical scrolls do not', async ({ page }) => {
    await openDemo(page);
    const cdp = await page.context().newCDPSession(page);
    const dialog = page.getByRole('dialog');

    // Edge swipe opens.
    await swipe(cdp, [6, 400], [200, 404]);
    await expect(dialog).toBeVisible();

    // The shell is pushed right and scaled.
    const shell = page.locator('.nav-shell');
    await expect(shell).toHaveAttribute('data-nav-open', 'true');
    await expect.poll(async () => (await shell.boundingBox())!.x).toBeGreaterThan(250);

    // A mostly vertical drag and a short leftward drag keep it open.
    await swipe(cdp, [150, 500], [140, 300]);
    await swipe(cdp, [150, 600], [125, 604]);
    await expect(dialog).toBeVisible();

    // Long leftward drag on the nav closes it.
    await swipe(cdp, [250, 600], [60, 606]);
    await expect(dialog).toHaveCount(0);
    await expect.poll(async () => (await shell.boundingBox())!.x).toBeLessThan(2);

    // Reopen, then close by swiping left on the pushed card sliver.
    await openDrawer(page);
    await expect(dialog).toBeVisible();
    await swipe(cdp, [370, 500], [120, 504]);
    await expect(dialog).toHaveCount(0);
  });

  test('tapping the pushed card closes the drawer', async ({ page }) => {
    await openDemo(page);
    await openDrawer(page);
    await expect(page.getByRole('dialog')).toBeVisible();
    // Tap once the card has finished pushing aside (340ms), as a person would.
    const shell = page.locator('.nav-shell');
    await expect.poll(async () => (await shell.boundingBox())!.x, { timeout: 3000 }).toBeGreaterThan(250);
    await page.waitForTimeout(150);
    await page.mouse.click(375, 420);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
});

test.describe('drawer redesign (390x844)', () => {
  test('dims the pushed card and shows divider and pill selection', async ({ page }) => {
    await openDemo(page);
    await openDrawer(page);
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    const shell = page.locator('.nav-shell');
    await expect.poll(async () => (await shell.boundingBox())!.x, { timeout: 3000 }).toBeGreaterThan(250);
    await expect
      .poll(() => page.evaluate(() => Number(getComputedStyle(document.querySelector('.nav-shell')!, '::after').opacity)))
      .toBeGreaterThan(0.9);
    await expect(dialog.getByTestId('drawer-header-divider')).toBeVisible();
    const current = dialog.locator('button[aria-current="true"]').first();
    await expect(current).toBeVisible();
    expect(await current.evaluate((el) => getComputedStyle(el).borderTopLeftRadius)).not.toBe('0px');
  });
});

for (const scheme of ['light', 'dark'] as const) {
  test(`pushed page stays flush with the top edge, no strip (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await openDemo(page);
    await openDrawer(page);
    const shell = page.locator('.nav-shell');
    await expect.poll(async () => (await shell.boundingBox())!.x, { timeout: 3000 }).toBeGreaterThan(300);
    await page.waitForTimeout(200);
    const box = (await shell.boundingBox())!;
    expect(Math.abs(box.y)).toBeLessThan(0.5);
    expect(box.height).toBeCloseTo(844, 0);
    expect(await shell.evaluate((el) => getComputedStyle(el).transform)).toMatch(/^matrix\(1, 0, 0, 1, [\d.]+, 0\)$/);
    // The demo strip no longer leaves an empty band above the card.
    expect((await page.locator('.nav-demo-strip').boundingBox())!.height).toBe(0);
  });
}
