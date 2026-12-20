import { test, expect, type Locator, type Page } from '@playwright/test';
import { showTasksIfPhone } from './support/phone';

// Dragging a task between the Plan list's time segments (Morning -> Afternoon).
// Rows only used the HTML5 `draggable` API, which a finger never triggers on a
// phone (Chromium touch emulation shows the same: no dragstart), so on a phone
// the drag did nothing. Touch now needs a press-and-hold, then a move; a plain
// swipe still scrolls the list and a tap still edits the title.

async function openGrouped(page: Page) {
  await page.addInitScript(() => localStorage.setItem('plan-list-default', 'grouped'));
  await page.goto('/demo-app');
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
  await showTasksIfPhone(page);
  await expect(page.getByRole('button', { name: /^Afternoon/ })).toBeVisible();
}

async function addTo(page: Page, segment: 'Morning' | 'Afternoon' | 'Evening', title: string) {
  await page.getByTitle(`Add to ${segment}`).click();
  await page.keyboard.type(title);
  await page.keyboard.press('Enter');
  await expect(row(page, title)).toBeVisible();
  await page.keyboard.press('Escape');
}

const row = (page: Page, title: string) => page.locator('[draggable="true"]').filter({ hasText: title });
const header = (page: Page, segment: string) => page.getByRole('button', { name: new RegExp(`^${segment}`) });
/** A whole section: its header, rows and the gap around them all take a drop. */
const zone = (page: Page, segment: string) => page.locator(`[data-drop-segment="${segment.toLowerCase()}"]`);
/** Bring a row out from under the docked composer before grabbing it. */
const centreInList = (page: Page, title: string) => row(page, title).evaluate((el) => el.scrollIntoView({ block: 'center' }));

/** The segment a row currently sits under: the last segment header above it. */
async function segmentOf(page: Page, title: string) {
  return row(page, title).evaluate((el) => {
    const heads = [...document.querySelectorAll('button')].filter((b) => /^(Anytime|Morning|Afternoon|Evening)/.test(b.textContent?.trim() ?? ''));
    const top = el.getBoundingClientRect().top;
    const above = heads.filter((b) => b.getBoundingClientRect().top < top);
    return above.length ? above[above.length - 1].textContent!.trim().replace(/\d.*$/, '').trim() : null;
  });
}

async function touchDrag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }, holdMs = 650) {
  const cdp = await page.context().newCDPSession(page);
  const pt = (x: number, y: number) => [{ x, y, id: 1 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(from.x, from.y) });
  await page.waitForTimeout(holdMs);
  const steps = 14;
  for (let i = 1; i <= steps; i++) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: pt(from.x + ((to.x - from.x) * i) / steps, from.y + ((to.y - from.y) * i) / steps),
    });
    await page.waitForTimeout(16);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(300);
}

const centre = async (l: Locator) => {
  const b = (await l.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

test.describe('desktop', () => {
  test('a mouse drag moves a task from Morning to Afternoon', async ({ page }) => {
    await openGrouped(page);
    await addTo(page, 'Morning', 'Drag me');
    expect(await segmentOf(page, 'Drag me')).toBe('Morning');
    await row(page, 'Drag me').dragTo(header(page, 'Afternoon'));
    await expect.poll(() => segmentOf(page, 'Drag me')).toBe('Afternoon');
  });

  test('an Evening task dropped in the gap above Morning lands in Morning', async ({ page }) => {
    // Owner report: Evening -> Morning took several tries. The gaps between sections
    // used to be margin that took no drop; they are now part of the sections.
    await page.setViewportSize({ width: 1280, height: 800 });
    await openGrouped(page);
    await addTo(page, 'Evening', 'Late task');
    expect(await segmentOf(page, 'Late task')).toBe('Evening');
    const from = await centre(row(page, 'Late task'));
    const box = (await zone(page, 'Morning').boundingBox())!;
    // Plain mouse steps: dragTo() scrolls the target into view mid-drag and loses the drag.
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x, from.y - 10, { steps: 3 });
    await page.mouse.move(from.x, box.y + 4, { steps: 12 });
    // Chromium only fires dragover on a mouse move, and on a loaded runner the last
    // one can be lost, leaving the highlight on the zone before. A hand never holds
    // perfectly still: nudge a pixel until the highlight catches up.
    let nudge = 0;
    await expect(async () => {
      nudge += 1;
      await page.mouse.move(from.x + (nudge % 2), box.y + 4);
      await expect(zone(page, 'Morning')).toHaveAttribute('data-drop-over', '', { timeout: 500 });
    }).toPass({ timeout: 5_000 });
    await page.mouse.up();
    await expect.poll(() => segmentOf(page, 'Late task')).toBe('Morning');
  });

  test('the task menu moves a task to another section', async ({ page }) => {
    await openGrouped(page);
    await addTo(page, 'Evening', 'Menu move');
    await row(page, 'Menu move').click({ button: 'right' });
    await expect(page.getByRole('menuitem', { name: 'Move to Evening' })).toHaveCount(0);
    await page.getByRole('menuitem', { name: 'Move to Morning' }).click();
    await expect.poll(() => segmentOf(page, 'Menu move')).toBe('Morning');
  });
});

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('press-and-hold then drag moves a task from Morning to Afternoon', async ({ page }) => {
    await openGrouped(page);
    await addTo(page, 'Morning', 'Drag me');
    expect(await segmentOf(page, 'Drag me')).toBe('Morning');
    const from = await centre(row(page, 'Drag me'));
    const to = await centre(header(page, 'Afternoon'));
    await touchDrag(page, { x: from.x, y: from.y }, { x: from.x, y: to.y });
    await expect.poll(() => segmentOf(page, 'Drag me')).toBe('Afternoon');
    // A drag is not a long-press toggle: the task did not become a daily repeat.
    await expect(page.getByText(/Set to repeat daily/i)).toHaveCount(0);
  });

  test('press-and-hold drags an Evening task into the empty space under Morning', async ({ page }) => {
    await openGrouped(page);
    await addTo(page, 'Evening', 'Late task');
    expect(await segmentOf(page, 'Late task')).toBe('Evening');
    await centreInList(page, 'Late task');
    const from = await centre(row(page, 'Late task'));
    const box = (await zone(page, 'Morning').boundingBox())!;
    // Below the header, where an empty section used to take no drop.
    await touchDrag(page, from, { x: from.x, y: box.y + box.height - 6 }, 400);
    await expect.poll(() => segmentOf(page, 'Late task')).toBe('Morning');
    await expect(page.locator('[data-drop-over]')).toHaveCount(0);
  });

  test('dropping onto another task lands next to it', async ({ page }) => {
    await openGrouped(page);
    await addTo(page, 'Morning', 'Drag me');
    const from = await centre(row(page, 'Drag me'));
    const to = await centre(row(page, 'Draft project notes'));
    await touchDrag(page, from, to);
    await expect.poll(() => segmentOf(page, 'Drag me')).toBe('Afternoon');
  });

  test('a quick vertical swipe over a task does not lift or move it', async ({ page }) => {
    await openGrouped(page);
    await addTo(page, 'Morning', 'Stay put');
    const from = await centre(row(page, 'Stay put'));
    await touchDrag(page, from, { x: from.x, y: from.y + 220 }, 0);
    expect(await segmentOf(page, 'Stay put')).toBe('Morning');
    // The row is not left lifted or ghosted.
    await expect(page.locator('[data-touch-drag-ghost]')).toHaveCount(0);
  });

  test('holding still opens the task menu and leaves the daily repeat alone', async ({ page }) => {
    // Owner report: the hold used to switch on "repeat daily" silently while the menu popped up.
    await openGrouped(page);
    await addTo(page, 'Morning', 'Repeat me');
    const at = await centre(row(page, 'Repeat me'));
    await touchDrag(page, at, at, 900);
    await expect(page.getByRole('menuitem', { name: 'Repeat daily' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'Delete task' })).toBeVisible();
    await expect(page.getByText(/Set to repeat daily/i)).toHaveCount(0);
    expect(await segmentOf(page, 'Repeat me')).toBe('Morning');
  });

  test('a quick tap on a task title still opens its editor', async ({ page }) => {
    await openGrouped(page);
    await addTo(page, 'Morning', 'Tap me');
    await row(page, 'Tap me').getByText('Tap me').tap();
    await expect(page.locator('input[value="Tap me"]')).toBeVisible();
  });
});
