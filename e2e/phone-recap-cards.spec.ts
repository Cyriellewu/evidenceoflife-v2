import { test, expect } from '@playwright/test';
import { switchToRecap } from './support/phone';
import { expectNoHorizontalOverflow } from './support/layout';

// Recap cards on a phone (375 / 390 / 430, plus 375 dark), on the backend-free demo.
// Owner report: half-width cards wrapped two-word titles ("Morning reset", "Call home")
// because the done mark sat beside the title and took its width.

test.describe('Recap half-width cards @phone', () => {
  test('a short task title stays on one line; its done mark sits by the time, above the title', async ({ page }) => {
    await page.goto('/demo-app');
    await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
    await switchToRecap(page);
    for (const name of ['Morning reset', 'Call home']) {
      const card = page.getByTestId('recap-entry').filter({ hasText: name }).first();
      await card.scrollIntoViewIfNeeded();
      const title = card.getByText(name, { exact: true }).first();
      // offsetHeight: cards are tilted a few degrees, which inflates the on-screen box.
      const lines = await title.evaluate((el) => Math.round((el as HTMLElement).offsetHeight / parseFloat(getComputedStyle(el).lineHeight)));
      expect(lines, `${name} should not wrap`).toBe(1);
      const status = card.getByTestId('recap-todo-status');
      await expect(status).toBeVisible();
      // Layout C (owner, 2026-12-17): the time and the mark share a small line above the title; no time column.
      const [s, t] = [(await status.boundingBox())!, (await title.boundingBox())!];
      const time = (await card.getByTestId('recap-time').boundingBox())!;
      expect(time.y + time.height, 'time sits above the title').toBeLessThanOrEqual(t.y + 1);
      expect(s.y + s.height, 'done mark sits above the title').toBeLessThanOrEqual(t.y + 1);
      expect(Math.abs(time.x - t.x), 'time starts where the title starts (no margin column)').toBeLessThanOrEqual(4);
      expect(s.x, 'done mark follows the time').toBeGreaterThanOrEqual(time.x + time.width - 1);
    }
  });

  test('stickers read as stickers (big), and nothing overlaps or overflows; one date stamp; a captioned print', async ({ page }) => {
    await page.goto('/demo-app');
    await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
    await switchToRecap(page);
    const stream = page.getByTestId('recap-stream').first();
    await expect(stream).toBeVisible({ timeout: 20_000 });

    // Card stickers: 36-40px (offsetWidth ignores the few degrees of tilt).
    const card = stream.getByTestId('recap-entry').first();
    await card.scrollIntoViewIfNeeded();
    const cardSticker = card.getByTestId('recap-sticker');
    const size = await cardSticker.evaluate((el) => (el as HTMLElement).offsetWidth);
    expect(size).toBeGreaterThanOrEqual(36);
    expect(size).toBeLessThanOrEqual(40);

    // Layout C: the time is a small line above the words (no time column), the sticker at the end of the line.
    const time = card.getByTestId('recap-time');
    const words = card.getByTestId('recap-words').locator('[data-recap-title]').first();
    const [sb, tb, wb] = [(await cardSticker.boundingBox())!, (await time.boundingBox())!, (await words.boundingBox())!];
    expect(tb.y + tb.height, 'time is above the words').toBeLessThanOrEqual(wb.y + 1);
    expect(Math.abs(tb.x - wb.x), 'time is in the words column, not a margin').toBeLessThanOrEqual(4);
    expect(sb.x, 'sticker sits after the words').toBeGreaterThanOrEqual(wb.x + 2);

    // Mini cards (desktop / side panels only now; the phone writes them as margin lines): a 32px sticker inside the card.
    const mini = stream.getByTestId('recap-mini-card').first();
    if (await mini.count()) {
      await mini.scrollIntoViewIfNeeded();
      const miniSticker = mini.getByTestId('recap-sticker');
      expect(await miniSticker.evaluate((el) => (el as HTMLElement).offsetWidth)).toBe(32);
      const [mb, sbb] = [(await mini.boundingBox())!, (await miniSticker.boundingBox())!];
      expect(sbb.x).toBeGreaterThanOrEqual(mb.x - 2);
      expect(sbb.x + sbb.width).toBeLessThanOrEqual(mb.x + mb.width + 2);
    }

    // The date is in the hero only: no ring stamp.
    await expect(page.getByTestId('recap-stamp')).toHaveCount(0);

    // A photo with a place: the polaroid caption is in the caption script and stays inside its print.
    const caption = stream.getByTestId('photo-caption').first();
    await caption.scrollIntoViewIfNeeded();
    await expect(caption).toBeVisible();
    expect(await caption.evaluate((el) => getComputedStyle(el).fontFamily)).toContain('Caveat');
    const [cb, pb] = [(await caption.boundingBox())!, (await caption.locator('xpath=..').boundingBox())!];
    expect(cb.x).toBeGreaterThanOrEqual(pb.x - 2);
    expect(cb.x + cb.width).toBeLessThanOrEqual(pb.x + pb.width + 2);

    await expectNoHorizontalOverflow(page);
  });

  test('layout C: prints alternate sides, words are never hidden under a print, every sticker can be tapped', async ({ page }) => {
    await page.goto('/demo-app');
    await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
    await switchToRecap(page);
    const stream = page.getByTestId('recap-stream').first();
    await expect(stream).toBeVisible({ timeout: 20_000 });
    // No boxed mini cards and no hour ruler on the phone: each entry writes its time above its words.
    await expect(stream.getByTestId('recap-mini-card')).toHaveCount(0);
    await expect(stream.getByTestId('recap-ruler')).toHaveCount(0);

    const sides = await stream.getByTestId('recap-print').evaluateAll((els) => els.map(el => el.getAttribute('data-side')));
    expect(sides.length).toBeGreaterThan(1);
    sides.forEach((side, i) => expect(side).toBe(i % 2 === 0 ? 'left' : 'right'));

    // Each title / words line: the topmost element at the middle of every rendered line is that text.
    const hidden = await stream.evaluate(async (root) => {
      const bad: string[] = [];
      const targets = [...root.querySelectorAll('[data-testid="recap-words"] [data-recap-title], [data-testid="recap-time"]')] as HTMLElement[];
      for (const el of targets) {
        el.scrollIntoView({ block: 'center' });
        await new Promise(r => requestAnimationFrame(() => r(null)));
        const range = document.createRange();
        range.selectNodeContents(el);
        for (const r of range.getClientRects()) {
          if (r.width < 2 || r.height < 2) continue;
          const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
          if (hit && !el.contains(hit) && !hit.contains(el)) bad.push(`${el.textContent?.slice(0, 30)} under ${hit.getAttribute('data-testid') ?? hit.tagName}`);
        }
      }
      return bad;
    });
    expect(hidden, 'no words or times covered').toEqual([]);

    // Every sticker button is on top at its centre (tappable, not under a print).
    const covered = await stream.evaluate(async (root) => {
      const bad: string[] = [];
      for (const btn of [...root.querySelectorAll('button:has([data-testid="recap-sticker"])')] as HTMLElement[]) {
        btn.scrollIntoView({ block: 'center' });
        await new Promise(r => requestAnimationFrame(() => r(null)));
        const b = btn.getBoundingClientRect();
        const hit = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
        if (hit && !btn.contains(hit)) bad.push(`${btn.getAttribute('aria-label')} under ${hit.getAttribute('data-testid') ?? hit.tagName}`);
      }
      return bad;
    });
    expect(covered, 'no sticker under another element').toEqual([]);

    // Owner (2026-12-17): every time sits on a line above its words (no time column), and
    // when an entry's prints are stacked, the time and words come first, the prints under them.
    const order = await stream.evaluate((root) => {
      const bad: string[] = [];
      for (const entry of [...root.querySelectorAll('[data-testid="recap-entry"]')] as HTMLElement[]) {
        const time = entry.querySelector('[data-testid="recap-time"]');
        const title = entry.querySelector('[data-testid="recap-words"] [data-recap-title]');
        if (time && title) {
          const [tb, wb] = [time.getBoundingClientRect(), title.getBoundingClientRect()];
          if (tb.bottom > wb.top + 1) bad.push(`${title.textContent?.slice(0, 20)}: time not above`);
          if (Math.abs(tb.left - wb.left) > 4) bad.push(`${title.textContent?.slice(0, 20)}: time in a column`);
        }
        const print = entry.querySelector('[data-testid="recap-print"]');
        const words = entry.querySelector('[data-testid="recap-words"]');
        if (entry.className.includes('flex-col') && print && words && words.getBoundingClientRect().bottom > print.getBoundingClientRect().top + 8) bad.push(`${title?.textContent?.slice(0, 20)}: words not above the stacked prints`);
      }
      return bad;
    });
    expect(order, 'time above words; words above stacked prints').toEqual([]);
    await expectNoHorizontalOverflow(page);
  });
});
