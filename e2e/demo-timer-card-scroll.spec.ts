import { test, expect, type Page } from '@playwright/test';

// Owner (2026-12-21): "timer 展开的时候都无法上下滑". The focus card has no
// backdrop: while it is open the page behind still scrolls with the wheel, and
// the card stays open. A click outside the card minimises it to the pill.
test.use({ viewport: { width: 1280, height: 800 } });

async function openCard(page: Page) {
  await page.goto('/demo-app');
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
  await page.getByTestId('task-timer-button').filter({ visible: true }).last().click();
  const pill = page.locator('[data-floating-timer]:visible').first();
  await expect(pill).toBeVisible();
  await pill.click();
  await expect(page.getByTestId('focus-panel')).toBeVisible();
  await expect(page.getByTestId('focus-backdrop')).toHaveCount(0);
}

/** The nearest scrollable box under a point, tagged so the test can read it again. */
async function tagScrollerAt(page: Page, x: number, y: number) {
  return page.evaluate(([px, py]) => {
    let el = document.elementFromPoint(px, py) as HTMLElement | null;
    while (el) {
      const style = getComputedStyle(el);
      if (/(auto|scroll)/.test(style.overflowY) && el.scrollHeight > el.clientHeight + 20) break;
      el = el.parentElement;
    }
    const target = el ?? (document.scrollingElement as HTMLElement);
    target.setAttribute('data-e2e-scroller', '1');
    target.scrollTop = 0;
    return target.scrollHeight > target.clientHeight;
  }, [x, y]);
}

test('the page behind the open focus card scrolls with the wheel; the card stays open', async ({ page }) => {
  await openCard(page);
  // A point on the timeline, well clear of the card in the bottom-right corner.
  const x = 900;
  const y = 450;
  expect(await tagScrollerAt(page, x, y)).toBe(true);
  const scroller = page.locator('[data-e2e-scroller="1"]');
  const before = await scroller.evaluate(el => el.scrollTop);
  await page.mouse.move(x, y);
  await page.mouse.wheel(0, 400);
  await expect.poll(() => scroller.evaluate(el => el.scrollTop)).toBeGreaterThan(before);
  await expect(page.getByTestId('focus-panel')).toBeVisible();
});

test('a click outside the card minimises it to the pill', async ({ page }) => {
  await openCard(page);
  await page.getByText('Sample data, not saved').click();
  await expect(page.getByTestId('focus-panel')).toHaveCount(0);
  await expect(page.locator('[data-floating-timer]:visible')).toHaveCount(1);
});
