import { test, expect, type Page } from '@playwright/test';

// Library > Notes: category chips reorder by long-press + drag on a phone
// (the old HTML5 draggable never fired on iOS) and with a mouse drag.
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

async function openNotes(page: Page) {
  await page.goto('/demo-app');
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Open menu' }).focus();
  await page.keyboard.press('Enter');
  const drawer = page.getByRole('dialog');
  await expect(drawer).toBeVisible();
  await drawer.getByRole('button', { name: /^(Library|Notes)/ }).first().click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'New category' })).toBeVisible();
}

const order = (page: Page) => page.getByTestId('category-chip').evaluateAll(chips =>
  chips.map(c => c.querySelector('button[aria-pressed]')?.textContent?.trim() ?? ''));

async function center(page: Page, name: string) {
  const chip = page.getByTestId('category-chip').filter({ has: page.getByRole('button', { name, exact: true }) });
  const box = (await chip.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

test('long-press and drag swaps two category chips on touch, and the order persists', async ({ page }) => {
  await openNotes(page);
  expect(await order(page)).toEqual(["When I'm Free", 'Reminders']);

  const from = await center(page, 'Reminders');
  const to = await center(page, "When I'm Free");
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: string, x: number, y: number) => cdp.send('Input.dispatchTouchEvent', {
    type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
  });
  await touch('touchStart', from.x, from.y);
  await page.waitForTimeout(400); // past the 250ms long-press activation
  const steps = 8;
  for (let i = 1; i <= steps; i++) {
    await touch('touchMove', from.x + ((to.x - from.x) * i) / steps, from.y + ((to.y - from.y) * i) / steps);
    await page.waitForTimeout(30);
  }
  await touch('touchEnd', to.x, to.y);

  await expect.poll(() => order(page)).toEqual(['Reminders', "When I'm Free"]);
  await page.reload();
  await openNotes(page);
  expect(await order(page)).toEqual(['Reminders', "When I'm Free"]);
});

test('a mouse drag reorders chips too', async ({ page }) => {
  await openNotes(page);
  const from = await center(page, "When I'm Free");
  const to = await center(page, 'Reminders');
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 10, from.y + 2, { steps: 3 });
  // dnd-kit measures the drop targets once the drag starts; give it a frame, and
  // rest on the target before letting go, as a person would (CI is slower).
  await page.waitForTimeout(100);
  await page.mouse.move(to.x, to.y, { steps: 10 });
  await page.waitForTimeout(150);
  await page.mouse.up();
  await expect.poll(() => order(page)).toEqual(['Reminders', "When I'm Free"]);
});

test('a tap on a chip still just selects it', async ({ page }) => {
  await openNotes(page);
  await page.getByRole('button', { name: 'Reminders', exact: true }).tap();
  await expect(page.getByPlaceholder(/^New note in Reminders/)).toBeVisible();
  expect(await order(page)).toEqual(["When I'm Free", 'Reminders']);
});
