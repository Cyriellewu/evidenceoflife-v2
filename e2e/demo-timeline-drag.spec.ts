import { test, expect, type Page } from '@playwright/test';

// Plan timeline blocks move and resize by dragging, on mouse and on touch.
// Touch needs a press-and-hold to pick a block up (a plain swipe scrolls the
// day); before that fix the browser cancelled the pointer after a few pixels
// and a finger could not move a block at all.
test.use({ hasTouch: true });

async function open(page: Page) {
  await page.goto('/demo-app');
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
  const block = page.locator('[data-plan-block="true"]').filter({ hasText: 'Call home' }).first();
  await expect(block).toBeVisible();
  await block.scrollIntoViewIfNeeded();
  return block;
}
const metrics = (block: ReturnType<Page['locator']>) => block.evaluate((el) => {
  const r = el.getBoundingClientRect();
  return { top: Math.round(r.top), height: Math.round(r.height) };
});

test.describe('plan timeline drag', () => {
  test('a mouse drag on the block changes its time', async ({ page }) => {
    const block = await open(page);
    const before = await metrics(block);
    const box = (await block.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 60, { steps: 8 });
    await page.mouse.up();
    const after = await metrics(block);
    expect(Math.abs(after.top - before.top) + Math.abs(after.height - before.height)).toBeGreaterThan(8);
  });

  test('dragging the bottom edge resizes the block', async ({ page }) => {
    const block = await open(page);
    const before = await metrics(block);
    const box = (await block.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height - 3);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height + 50, { steps: 8 });
    await page.mouse.up();
    expect((await metrics(block)).height).toBeGreaterThan(before.height + 8);
  });

  test('a touch press-and-hold then drag moves the block', async ({ page }) => {
    const block = await open(page);
    const before = await metrics(block);
    const box = (await block.boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await page.waitForTimeout(500);
    for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + i * 8 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(200);
    const after = await metrics(block);
    expect(Math.abs(after.top - before.top) + Math.abs(after.height - before.height)).toBeGreaterThan(8);
  });

  test('a touch swipe over a block scrolls the day and leaves the block alone', async ({ page }) => {
    const block = await open(page);
    const scroller = page.locator('.scrollbar-slim').filter({ has: page.locator('[data-plan-block="true"]') }).first();
    const heightBefore = (await metrics(block)).height;
    const scrollBefore = await scroller.evaluate((el) => el.scrollTop);
    const box = (await block.boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let i = 1; i <= 10; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - i * 12 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(300);
    // The block's own height is unchanged (it was not dragged or resized).
    expect((await metrics(block)).height).toBe(heightBefore);
    const scrollAfter = await scroller.evaluate((el) => el.scrollTop);
    expect(scrollAfter).not.toBe(scrollBefore);
  });
});

test('timeline blocks carry a hand-drawn outline over their solid fill', async ({ page }) => {
  const block = await open(page);
  await expect(block.getByTestId('doodle-block-outline').first()).toBeAttached();
  await expect(page.getByTestId('doodle-wobble-defs')).toBeAttached();
});

test('a timer-recorded step session is drawn like any finished block', async ({ page }) => {
  // The stress fixture has a step whose timer is running. Let it run for 20 minutes, then
  // finish it: its session is saved and drawn as a segment inside the task's timeline block.
  await page.clock.install({ time: new Date(2026, 3, 8, 10, 0, 0) });
  await page.goto('/demo-app?fixture=stress');
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
  const row = page.locator('div[draggable="true"]').filter({ has: page.locator('p[title="Integration round interview with the platform team"]') });
  await row.getByRole('button', { name: 'Expand steps' }).click();
  await page.clock.fastForward('00:20:00');
  await page.getByRole('button', { name: 'Mark step complete' }).nth(1).click();
  const segment = page.getByTestId('step-segment').first();
  await expect(segment).toBeAttached();
  await expect(segment.getByTestId('doodle-block-outline')).toBeAttached();
  await expect(segment.getByTestId('timeline-done-hatch')).toBeAttached();
  expect(await segment.evaluate((el) => getComputedStyle(el).boxShadow)).toBe('none');
});
