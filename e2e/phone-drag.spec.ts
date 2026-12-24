import { test, expect, type Page } from '@playwright/test';
import { openStress, shot, STRESS, taskRow, taskTitle } from './support/stress';

// A real finger: touchstart, a press-and-hold, then a slow drag, sent through
// CDP Input.dispatchTouchEvent (the browser's own touch pipeline, not synthetic
// DOM events), moving a task from the Morning section to Afternoon.

const segmentHeader = (page: Page, label: string) =>
  page.locator('button').filter({ hasText: new RegExp(`^${label}\\s*\\d*$`) }).first();

// 450ms: past the 300ms drag hold, short of the 700ms still-hold that opens the task menu.
async function touchDrag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }, holdMs = 450) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', p?: { x: number; y: number }) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y }] : [] });
  await send('touchStart', from);
  await page.waitForTimeout(holdMs);
  const steps = 24;
  for (let i = 1; i <= steps; i += 1) {
    await send('touchMove', {
      x: from.x + ((to.x - from.x) * i) / steps,
      y: from.y + ((to.y - from.y) * i) / steps,
    });
    await page.waitForTimeout(16);
  }
  await page.waitForTimeout(150);
  await send('touchEnd');
  await cdp.detach();
}

test.describe('Plan Tasks touch drag @phone', () => {
  async function setup(page: Page) {
    // Segment headers (Morning / Afternoon / Evening) only exist in the grouped list; the phone default is flat.
    await page.addInitScript(() => localStorage.setItem('plan-list-default', 'grouped'));
    await openStress(page);
    const row = taskRow(page, STRESS.stepsTask);
    const afternoon = segmentHeader(page, 'Afternoon');
    const evening = segmentHeader(page, 'Evening');
    await row.scrollIntoViewIfNeeded();
    // Put the row near the top so the Afternoon header is also on screen.
    await page.evaluate(() => document.querySelector('div[draggable="true"]')?.scrollIntoView({ block: 'start' }));
    await row.scrollIntoViewIfNeeded();
    // Titles wrap in full, so this row can be four lines tall at 375px: bring it to the
    // top so the Afternoon header sits above the floating timer pill, not under it.
    await row.evaluate((el) => el.scrollIntoView({ block: 'start' }));
    await expect(afternoon).toBeVisible();
    const sectionOf = async () => {
      const r = (await taskRow(page, STRESS.stepsTask).boundingBox())!;
      const a = (await afternoon.boundingBox())!;
      const e = (await evening.boundingBox())!;
      return r.y > a.y && r.y < e.y ? 'afternoon' : r.y < a.y ? 'before-afternoon' : 'evening-or-later';
    };
    expect(await sectionOf()).toBe('before-afternoon');
    return { row, afternoon, sectionOf };
  }

  // Control: proves the selectors and the drop target work, so the touch failure below is about touch.
  test('control: a mouse drag moves a task from Morning to Afternoon', async ({ page }) => {
    const { row, afternoon, sectionOf } = await setup(page);
    await row.dragTo(afternoon, { targetPosition: { x: 40, y: 12 } });
    await expect.poll(sectionOf, { timeout: 5000 }).toBe('afternoon');
  });

  test('long-press drag moves a task from Morning to Afternoon', async ({ page }, info) => {
    // Failed before useTouchTaskDrag: task rows used HTML5 `draggable`, which a finger never starts.
    const { row, afternoon, sectionOf } = await setup(page);
    const rowBox = (await row.boundingBox())!;
    const title = (await taskTitle(page, STRESS.stepsTask).boundingBox())!;
    const from = { x: title.x + 30, y: title.y + title.height / 2 };
    const headerBox = (await afternoon.boundingBox())!;
    const to = { x: rowBox.x + rowBox.width / 2, y: headerBox.y + headerBox.height + 30 };

    await touchDrag(page, from, to);
    await shot(page, info, 'drag-after');
    await expect.poll(sectionOf, { timeout: 5000, message: 'task should now sit under the Afternoon header' }).toBe('afternoon');
  });
});
