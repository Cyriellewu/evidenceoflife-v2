import { test, expect, type Page } from '@playwright/test';
import { goViaNav, openDrawer } from './support/phone';
import { openStress } from './support/stress';

// Smoothness audit #2 and #3, as frame sequences: record one value per
// animation frame while something closes, and check it moved through the
// frames instead of holding still and then jumping (the drawer card) or
// disappearing in one frame (the Calendar event card).

type Sample = { t: number; v: number | null };

/** Start recording `probe` every frame for `ms`; resolves with the samples. */
async function record(page: Page, probe: string, ms: number): Promise<void> {
  await page.evaluate(([probeSrc, dur]) => {
    const read = new Function(probeSrc) as () => number | null;
    const out: Sample[] = [];
    const t0 = performance.now();
    (window as unknown as { __frames: Promise<Sample[]> }).__frames = new Promise(resolve => {
      const tick = () => {
        const t = performance.now() - t0;
        out.push({ t: Math.round(t), v: read() });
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

    await record(page, "return document.querySelector('.nav-shell').getBoundingClientRect().x;", 900);
    await page.getByRole('dialog').getByRole('button', { name: 'Calendar', exact: true }).click();
    const xs = (await frames(page)).map(s => s.v as number);

    expect(xs.at(-1)!).toBeLessThan(1);
    // Never moves back out while closing.
    for (let i = 1; i < xs.length; i++) expect(xs[i]).toBeLessThanOrEqual(xs[i - 1] + 0.5);
    // Passes through several in-between positions (it used to hold at ~312px for
    // 400ms, then jump home in one frame).
    const between = new Set(xs.filter(x => x > 4 && x < startX - 4).map(x => Math.round(x)));
    expect(between.size).toBeGreaterThanOrEqual(3);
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
