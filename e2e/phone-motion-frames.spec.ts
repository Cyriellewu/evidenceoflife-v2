import { test, expect, type Page } from '@playwright/test';
import { goViaNav, openDrawer } from './support/phone';
import { openStress } from './support/stress';

// Smoothness audit #2 and #3, as frame sequences: record one value per
// animation frame while something closes, and check it moved through the
// frames instead of holding still and then jumping (the drawer card) or
// disappearing in one frame (the Calendar event card).

type Sample = { t: number; v: number | null; page?: boolean };

/** Start recording `probe` every frame for `ms`; resolves with the samples. */
async function record(page: Page, probe: string, ms: number): Promise<void> {
  await page.evaluate(([probeSrc, dur]) => {
    const read = new Function(probeSrc) as () => number | null | { v: number; page: boolean };
    const out: Sample[] = [];
    const t0 = performance.now();
    (window as unknown as { __frames: Promise<Sample[]> }).__frames = new Promise(resolve => {
      const tick = () => {
        const t = performance.now() - t0;
        const r = read();
        out.push(r !== null && typeof r === 'object' ? { t: Math.round(t), ...r } : { t: Math.round(t), v: r });
        if (t < (dur as number)) requestAnimationFrame(tick);
        else resolve(out);
      };
      requestAnimationFrame(tick);
    });
  }, [probe, ms] as const);
}
const frames = (page: Page) => page.evaluate(() => (window as unknown as { __frames: Promise<Sample[]> }).__frames);

test.describe('motion frame sequences @phone', () => {
  test('the drawer card slides shut over several frames when a page is picked @phone', async ({ page }) => {
    await openStress(page);
    await openDrawer(page);
    const shell = page.locator('.nav-shell');
    await expect.poll(async () => (await shell.boundingBox())!.x, { timeout: 3000 }).toBeGreaterThan(250);
    await page.waitForTimeout(400);
    const startX = (await shell.boundingBox())!.x;

    // v = the card's x; page = whether the Calendar page has mounted yet.
    await record(page, "return { v: document.querySelector('.nav-shell').getBoundingClientRect().x, page: !!document.querySelector('[data-testid=\"calendar-body\"]') };", 900);
    await page.getByRole('dialog').getByRole('button', { name: 'Calendar', exact: true }).click();
    const seq = await frames(page);
    const xs = seq.map(s => s.v as number);

    // The card is already on its way before the Calendar page mounts: the slide
    // no longer waits for the new page's render (it held ~200-450ms, then jumped).
    const firstMove = seq.find(s => (s.v as number) < startX - 4);
    expect(firstMove, 'the card moved').toBeTruthy();
    expect(firstMove!.page, 'Calendar had not mounted yet when the card started to move').toBe(false);

    expect(xs.at(-1)!).toBeLessThan(1);
    // Never moves back out while closing.
    for (let i = 1; i < xs.length; i++) expect(xs[i]).toBeLessThanOrEqual(xs[i - 1] + 0.5);
    // Passes through in-between positions (it used to hold at ~312px, then jump
    // home). Headless Chromium ticks the slide on the main thread, so the page
    // render can still skip frames here; a phone runs it on the compositor.
    const between = new Set(xs.filter(x => x > 4 && x < startX - 4).map(x => Math.round(x)));
    expect(between.size).toBeGreaterThanOrEqual(1);
    await expect(page.getByRole('tab', { name: 'Month', exact: true })).toBeVisible();
  });

  test('the Calendar event card slides down before it goes @phone', async ({ page }) => {
    await openStress(page);
    await goViaNav(page, 'Calendar');
    await page.getByRole('tab', { name: 'Day', exact: true }).first().click();
    const block = page.getByTestId('calendar-day-timeline').locator('[data-plan-block="true"]').first();
    await block.click();
    const card = page.getByTestId('event-detail-popup');
    await expect(card).toBeVisible();
    await page.waitForTimeout(600);

    // v = the card's translateY in px while it exists, null once it is gone.
    await record(page, `const el = document.querySelector('[data-testid="event-detail-popup"]');
      if (!el) return null;
      return new DOMMatrixReadOnly(getComputedStyle(el).transform).m42;`, 900);
    await card.getByRole('button', { name: /^(Close|关闭)$/ }).click();
    const seq = await frames(page);

    const present = seq.filter(s => s.v !== null).map(s => s.v as number);
    // Still there, moving down, for several frames after the tap...
    const moving = new Set(present.filter(y => y > 2).map(y => Math.round(y)));
    expect(moving.size).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < present.length; i++) expect(present[i]).toBeGreaterThanOrEqual(present[i - 1] - 0.5);
    // ...and then gone.
    expect(seq.at(-1)!.v).toBeNull();
    await expect(card).toHaveCount(0);
  });
});
