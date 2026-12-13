import { test, expect, type CDPSession, type Page } from '@playwright/test';

// Swiping the Today content moves between Tasks / Timeline / Recap on a phone,
// using real touch input through CDP. Edge swipes still belong to the drawer.
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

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

async function openDemo(page: Page) {
  await page.goto('/demo-app');
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
}

// The composer is a fixed dock measured from its pane. A measurement taken
// while the drawer shell was scaled/pushed used to leave it a tiny sliver.
async function expectComposerFullWidth(page: Page, placeholder: RegExp) {
  const composer = page.getByPlaceholder(placeholder).filter({ visible: true }).first();
  await expect(composer).toBeVisible();
  await expect.poll(async () => (await composer.boundingBox())?.width ?? 0).toBeGreaterThan(300);
  await expect.poll(async () => {
    const b = await composer.boundingBox();
    return b ? b.x + b.width : 0;
  }).toBeLessThanOrEqual(390);
}

test('swiping the content switches panes; edge swipes open the drawer instead', async ({ page }) => {
  await openDemo(page);
  const cdp = await page.context().newCDPSession(page);
  const tab = (name: string) => page.getByRole('tab', { name, exact: true });

  await expect(tab('Recap')).toHaveAttribute('aria-selected', 'true');
  await expectComposerFullWidth(page, /What happened/i);

  // Drawer open (edge swipe) and close (swipe left) must not squeeze the composer.
  await swipe(cdp, [6, 400], [200, 404]);
  await expect(page.getByRole('dialog')).toBeVisible();
  // Scrolling the pushed card fires scroll events while the shell is scaled.
  await page.evaluate(() => window.dispatchEvent(new Event('scroll')));
  await page.waitForTimeout(100);
  // Open, the composer is scaled with the card (about 0.92 x 336), never a sliver.
  await expect.poll(async () => (await page.getByPlaceholder(/What happened/i).filter({ visible: true }).first().boundingBox())?.width ?? 0).toBeGreaterThan(250);
  await swipe(cdp, [250, 600], [60, 606]);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expectComposerFullWidth(page, /What happened/i);

  // Right swipe (finger moves right) goes back: Recap -> Timeline -> Tasks.
  await swipe(cdp, [120, 500], [300, 506]);
  await expect(tab('Timeline')).toHaveAttribute('aria-selected', 'true');
  await swipe(cdp, [120, 500], [300, 506]);
  await expect(tab('Tasks')).toHaveAttribute('aria-selected', 'true');
  await expectComposerFullWidth(page, /add a task/i);

  // No pane before Tasks: nothing changes.
  await swipe(cdp, [120, 500], [300, 506]);
  await expect(tab('Tasks')).toHaveAttribute('aria-selected', 'true');

  // Left swipe goes forward; a mostly vertical drag does not switch.
  await swipe(cdp, [300, 500], [120, 506]);
  await expect(tab('Timeline')).toHaveAttribute('aria-selected', 'true');
  await swipe(cdp, [200, 600], [190, 300]);
  await expect(tab('Timeline')).toHaveAttribute('aria-selected', 'true');

  // Tapping a segment still works.
  await tab('Recap').click();
  await expect(tab('Recap')).toHaveAttribute('aria-selected', 'true');
  await expectComposerFullWidth(page, /What happened/i);

  // A swipe from the left edge opens the drawer and leaves the pane alone.
  await swipe(cdp, [6, 400], [200, 404]);
  await expect(page.getByRole('dialog')).toBeVisible();
  await swipe(cdp, [250, 600], [60, 606]);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(tab('Recap')).toHaveAttribute('aria-selected', 'true');
  await expectComposerFullWidth(page, /What happened/i);
});
