import { test, expect, type CDPSession, type Page } from '@playwright/test';
import { switchToRecap } from './support/phone';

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
  const composer = page.getByPlaceholder(placeholder).filter({ visible: true }).first().locator('xpath=ancestor::*[@data-testid="composer-box"]');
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

  // A phone opens Plan on Tasks.
  await expect(tab('Tasks')).toHaveAttribute('aria-selected', 'true');
  await switchToRecap(page);
  await expectComposerFullWidth(page, /What happened/i);

  // The switcher sits below the composer, fully on screen (safe-area aware).
  const composerBox = await page.getByTestId('composer-box').filter({ visible: true }).first().boundingBox();
  const switcherBox = await page.getByRole('tablist', { name: 'Today view' }).filter({ visible: true }).boundingBox();
  expect(switcherBox!.y).toBeGreaterThanOrEqual(composerBox!.y + composerBox!.height);
  // Breathing room between the input and the dock (was about 4px).
  expect(switcherBox!.y - (composerBox!.y + composerBox!.height)).toBeGreaterThanOrEqual(10);
  expect(switcherBox!.y + switcherBox!.height).toBeLessThanOrEqual(844);

  // Drawer open (edge swipe) and close (swipe left) must not squeeze the composer.
  await swipe(cdp, [6, 400], [200, 404]);
  await expect(page.getByRole('dialog')).toBeVisible();
  // Scrolling the pushed card fires scroll events while the shell is scaled.
  await page.evaluate(() => window.dispatchEvent(new Event('scroll')));
  await page.waitForTimeout(100);
  // Open, the composer is scaled with the card (about 0.92 x 336), never a sliver.
  await expect.poll(async () => (await page.getByPlaceholder(/What happened/i).filter({ visible: true }).first().locator('xpath=ancestor::*[@data-testid="composer-box"]').boundingBox())?.width ?? 0).toBeGreaterThan(250);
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
  // (Reading down may tuck the switcher away, hiding it from the a11y tree, so check the DOM.)
  await expect(page.locator('[data-testid=sliding-segmented] [aria-selected=true]').filter({ visible: true })).toHaveText('Timeline');

  // Tapping a segment still works (bring the switcher back first if reading tucked it away).
  if ((await page.getByTestId('today-switcher-dock').getAttribute('data-state')) === 'collapsed') {
    await page.getByTestId('today-switcher-chip').click();
  }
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

test('the switcher tucks into a chip while reading down and returns on scroll up', async ({ page }) => {
  await openDemo(page);
  await switchToRecap(page);
  const dock = page.getByTestId('today-switcher-dock');
  await expect(dock).toHaveAttribute('data-state', 'expanded');
  const scrollTo = (top: number) => page.evaluate((y) => {
    const els = Array.from(document.querySelectorAll<HTMLElement>('*')).filter(
      (el) => el.scrollHeight > el.clientHeight + 100 && /(auto|scroll)/.test(getComputedStyle(el).overflowY),
    );
    els.sort((a, b) => (b.scrollHeight - b.clientHeight) - (a.scrollHeight - a.clientHeight));
    if (els[0]) els[0].scrollTop = y;
  }, top);

  const composer = page.getByTestId('composer-box').filter({ visible: true }).first();
  const expandedBox = (await composer.boundingBox())!;

  await scrollTo(60);
  await page.waitForTimeout(50);
  // Scrolling DOWN collapses the three tabs into one pill...
  await scrollTo(200);
  await expect(dock).toHaveAttribute('data-state', 'collapsed');
  const chip = page.getByTestId('today-switcher-chip');
  await expect(chip).toBeVisible();
  await page.waitForTimeout(400);
  // ...on the SAME ROW as the input, immediately to its left (never beneath it).
  const pillBox = (await chip.boundingBox())!;
  const inlineBox = (await composer.boundingBox())!;
  expect(pillBox.x + pillBox.width).toBeLessThanOrEqual(inlineBox.x);
  expect(inlineBox.x - (pillBox.x + pillBox.width)).toBeLessThan(20);
  expect(pillBox.y + pillBox.height).toBeGreaterThan(inlineBox.y);
  expect(pillBox.y).toBeLessThan(inlineBox.y + inlineBox.height);
  expect(Math.abs(pillBox.y + pillBox.height - (inlineBox.y + inlineBox.height))).toBeLessThanOrEqual(6);
  // Both are pinned to the very bottom; the input dropped and narrowed to make room.
  expect(inlineBox.y + inlineBox.height).toBeGreaterThan(expandedBox.y + expandedBox.height);
  expect(inlineBox.y + inlineBox.height).toBeLessThanOrEqual(844);
  expect(inlineBox.width).toBeLessThan(expandedBox.width - 40);
  await page.screenshot({ path: process.env.DOCK_SHOT_COLLAPSED ?? 'test-results/dock-collapsed.png' });

  // Scrolling back UP expands the tabs above/below the input again.
  await scrollTo(120);
  await expect(dock).toHaveAttribute('data-state', 'expanded');
  await page.waitForTimeout(400);
  const back = (await composer.boundingBox())!;
  const tabs = (await page.getByRole('tablist', { name: 'Today view' }).filter({ visible: true }).boundingBox())!;
  expect(tabs.y).toBeGreaterThanOrEqual(back.y + back.height);
  expect(back.width).toBeGreaterThan(inlineBox.width + 40);
  await page.screenshot({ path: process.env.DOCK_SHOT_EXPANDED ?? 'test-results/dock-expanded.png' });

  // Collapse again, then tap the chip to bring the switcher back.
  await scrollTo(260);
  await expect(dock).toHaveAttribute('data-state', 'collapsed');
  await page.getByTestId('today-switcher-chip').click();
  await expect(dock).toHaveAttribute('data-state', 'expanded');
});

test('dragging the switcher thumb follows the finger and snaps to a segment; swiping content moves it live', async ({ page }) => {
  await openDemo(page);
  const cdp = await page.context().newCDPSession(page);
  const tab = (name: string) => page.getByRole('tab', { name, exact: true });
  const thumb = page.getByRole('tablist').filter({ has: page.getByTestId('today-mode-recap') }).getByTestId('sliding-thumb').filter({ visible: true });
  const thumbX = async () => (await thumb.boundingBox())!.x;
  await switchToRecap(page);
  await expect.poll(thumbX).toBeGreaterThan(200);

  const sw = (await tab('Tasks').boundingBox())!;
  const rc = (await tab('Recap').boundingBox())!;
  const y = rc.y + rc.height / 2;
  const point = (x: number) => [{ x, y, id: 1 }];

  // Hold and drag the thumb left: it follows the finger, and release snaps to Tasks.
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point(rc.x + rc.width / 2) });
  for (let i = 1; i <= 10; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: point(rc.x + rc.width / 2 - i * ((rc.x - sw.x) / 10)) });
  }
  const mid = await thumbX();
  expect(mid).toBeLessThan(rc.x - 20);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(tab('Tasks')).toHaveAttribute('aria-selected', 'true');
  await expect.poll(thumbX).toBeLessThan(sw.x + 10);

  // Swiping the content left moves the thumb before release.
  const before = await thumbX();
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 300, y: 500, id: 1 }] });
  for (let i = 1; i <= 8; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 300 - i * 15, y: 500, id: 1 }] });
  }
  await expect.poll(thumbX).toBeGreaterThan(before + 5);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(tab('Timeline')).toHaveAttribute('aria-selected', 'true');
});

test('swiping the drawer open and closed on Calendar keeps Calendar, with no home page behind it', async ({ page }) => {
  await openDemo(page);
  const historyLength = () => page.evaluate(() => window.history.length);
  const startLength = await historyLength();
  const cdp = await page.context().newCDPSession(page);
  const dialog = page.getByRole('dialog');
  const calendarShown = () => expect(page.getByTestId('calendar-view-switcher').filter({ visible: true })).toBeVisible();

  // Go to Calendar through the drawer.
  await swipe(cdp, [6, 400], [200, 404]);
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Calendar' }).click();
  await expect(dialog).toHaveCount(0);
  await calendarShown();

  // Phones read an edge swipe as Back too, and Safari previews the previous
  // history entry while swiping. Switching tabs on a phone adds no entry, so
  // there is no home page behind Calendar to flash.
  expect(await historyLength()).toBe(startLength);
  await swipe(cdp, [6, 400], [200, 404]);
  await expect(dialog).toBeVisible();
  await calendarShown();

  // Swipe left to close, and sideways swipes in the content: still Calendar.
  await swipe(cdp, [250, 600], [60, 606]);
  await expect(dialog).toHaveCount(0);
  await swipe(cdp, [300, 500], [120, 506]);
  await swipe(cdp, [120, 500], [300, 506]);
  await expect(page.getByRole('tab', { name: 'Recap', exact: true })).toHaveCount(0);
  await calendarShown();
});
