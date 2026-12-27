import { test, expect, type Page, type Locator } from '@playwright/test';
import { pickTodayPane } from './support/phone';
import { openStress } from './support/stress';
import { expectNoHorizontalOverflow, expectNoOverlap, settle } from './support/layout';

// Owner (2026-12-18), from a real-phone screenshot of Recap:
// 1. "a lot of empty space on the left and right": stacked prints must use the column.
// 2. "If the user wants to choose the main photo, how? Can two photos swap places?"

async function openRecapStress(page: Page) {
  await openStress(page);
  await pickTodayPane(page, 'Recap');
  await expect(page.getByTestId('recap-stream').first()).toBeVisible();
}

/** The 14-photo stress moment: three prints and a "+11" badge. */
function bigCollage(page: Page) {
  return page.getByTestId('recap-collage').filter({ has: page.getByTestId('recap-collage-more') }).first();
}

const thumbSrc = (thumb: Locator) => thumb.locator('img').first().getAttribute('src');

/** A long press on `from`, then a drag onto `to`, with real touch events (Playwright has no touch drag). */
async function longPressDrag(page: Page, from: Locator, to: Locator) {
  const a = (await from.boundingBox())!;
  const b = (await to.boundingBox())!;
  const start = { x: a.x + a.width / 2, y: a.y + a.height / 2 };
  const end = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: string, p?: { x: number; y: number }) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 1 }] : [] });
  await touch('touchStart', start);
  await page.waitForTimeout(600);
  const steps = 12;
  for (let i = 1; i <= steps; i++) {
    await touch('touchMove', { x: start.x + ((end.x - start.x) * i) / steps, y: start.y + ((end.y - start.y) * i) / steps });
    await page.waitForTimeout(16);
  }
  await page.waitForTimeout(100);
  await touch('touchEnd');
}

test.describe('Recap photos on a phone @phone', () => {
  test('stacked prints use the width of the page: no wide empty strip beside them', async ({ page }) => {
    await openRecapStress(page);
    const collage = bigCollage(page);
    await collage.scrollIntoViewIfNeeded();
    // Measure once the pane's first layout shift (fonts, images) has finished.
    await settle(collage);
    const stream = (await page.getByTestId('recap-stream').first().boundingBox())!;
    const box = (await collage.boundingBox())!;
    const left = box.x - stream.x;
    const right = stream.x + stream.width - (box.x + box.width);
    // Before: a 300px cap left ~86px (a quarter of a 390 phone) empty on one side.
    expect(box.width / stream.width, `stack is ${Math.round(box.width)}px of a ${Math.round(stream.width)}px column`).toBeGreaterThanOrEqual(0.9);
    expect(Math.max(left, right), `empty strip beside the stack (left ${Math.round(left)}, right ${Math.round(right)})`).toBeLessThanOrEqual(24);
    // The page itself keeps a modest gutter, not a wide margin.
    const vw = page.viewportSize()!.width;
    expect(stream.x).toBeLessThanOrEqual(20);
    expect(vw - (stream.x + stream.width)).toBeLessThanOrEqual(20);
    await expectNoHorizontalOverflow(page);
  });

  test('a long place caption wraps inside the print, never cut off with an ellipsis', async ({ page }) => {
    await openRecapStress(page);
    const cap = page.getByTestId('photo-caption').filter({ hasText: 'Truckee River' });
    await cap.scrollIntoViewIfNeeded();
    await expect(cap).toHaveText('Truckee River Whitewater Park and Riverwalk District');
    const m = await cap.evaluate((el) => ({ sw: el.scrollWidth, cw: el.clientWidth, sh: el.scrollHeight, ch: el.clientHeight, overflow: getComputedStyle(el).textOverflow }));
    expect(m.overflow).not.toBe('ellipsis');
    expect(m.sw).toBeLessThanOrEqual(m.cw + 1);
    expect(m.sh).toBeLessThanOrEqual(m.ch + 1);
    const [cb, pb] = [(await cap.boundingBox())!, (await cap.locator('xpath=..').boundingBox())!];
    expect(cb.y + cb.height).toBeLessThanOrEqual(pb.y + pb.height + 2);
  });

  test('long-press a print and drop it on another: the two swap places', async ({ page }) => {
    await openRecapStress(page);
    const collage = bigCollage(page);
    await collage.scrollIntoViewIfNeeded();
    const thumbs = collage.getByTestId('photo-thumb');
    const [first, second] = [await thumbSrc(thumbs.nth(0)), await thumbSrc(thumbs.nth(1))];
    expect(first).not.toBe(second);
    await longPressDrag(page, thumbs.nth(1), thumbs.nth(0));
    await expect.poll(() => thumbSrc(thumbs.nth(0))).toBe(second);
    await expect.poll(() => thumbSrc(thumbs.nth(1))).toBe(first);
    // The pane did not switch and no viewer opened.
    await expect(page.getByTestId('photo-lightbox')).toHaveCount(0);
    await expect(page.getByTestId('recap-stream').first()).toBeVisible();
  });

  test('tap a print, "Set as main photo": it becomes the big print', async ({ page }) => {
    await openRecapStress(page);
    const collage = bigCollage(page);
    await collage.scrollIntoViewIfNeeded();
    const thumbs = collage.getByTestId('photo-thumb');
    const third = await thumbSrc(thumbs.nth(2));
    await thumbs.nth(2).locator('img').first().click();
    const viewer = page.getByTestId('photo-lightbox');
    await expect(viewer).toBeVisible();
    await viewer.getByRole('button', { name: 'Set as main photo' }).click();
    await expect(viewer.getByTestId('lightbox-main-note')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(viewer).toHaveCount(0);
    await expect.poll(() => thumbSrc(thumbs.nth(0))).toBe(third);
  });

  // Owner (2026-12-27), real-phone screenshot: a single print with no caption covered the next
  // entry's time ("16:34" half hidden under the frame's corner), and the "+ Fill in" line of the
  // two-hour gap after it was gone. A phone print sits under its own time, so it must never tuck
  // up under the print before it.
  test('a single print never covers the next entry\'s time, nor the fill-in line between them', async ({ page }) => {
    await openRecapStress(page);
    const entry = (id: string) => page.locator(`[data-testid="recap-entry"][data-entry-id="${id}"]`);
    const frame = (id: string) => entry(id).getByTestId('photo-thumb').first();
    const time = (id: string) => entry(id).getByTestId('recap-time');
    const sunset = entry('stress-moment-sunset');
    await sunset.scrollIntoViewIfNeeded();
    await settle(sunset);
    const bottom = async (l: Locator) => { const b = (await l.boundingBox())!; return b.y + b.height; };
    const top = async (l: Locator) => (await l.boundingBox())!.y;
    // The plain print (no words, no place: no caption) and the print before it are both single.
    await expect(entry('stress-moment-print').getByTestId('photo-caption')).toHaveCount(0);
    for (const [prev, next] of [['demo-moment-4', 'stress-moment-print'], ['stress-moment-print', 'stress-moment-sunset']] as const) {
      await expect(time(next)).toBeVisible();
      expect(await bottom(frame(prev)), `${prev}'s frame must end above ${next}'s time`).toBeLessThanOrEqual(await top(time(next)));
      await expectNoOverlap(frame(prev), time(next));
    }
    // The two-hour gap keeps its fill-in line, clear of the print above and the time below.
    const [lo, hi] = [await top(entry('stress-moment-print')), await top(sunset)];
    const fills = page.getByTestId('recap-fill-in');
    const between: Locator[] = [];
    for (const f of await fills.all()) { const y = await top(f); if (y > lo && y < hi) between.push(f); }
    expect(between, 'one fill-in line between the two prints').toHaveLength(1);
    const fill = between[0];
    await expect(fill).toBeVisible();
    expect(Number(await fill.getAttribute('data-gap-minutes'))).toBeGreaterThanOrEqual(60);
    await expectNoOverlap(frame('stress-moment-print'), fill);
    await expectNoOverlap(fill, time('stress-moment-sunset'));
  });
});
