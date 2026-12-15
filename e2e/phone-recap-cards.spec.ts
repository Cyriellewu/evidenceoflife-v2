import { test, expect } from '@playwright/test';
import { switchToRecap } from './support/phone';
import { expectNoHorizontalOverflow } from './support/layout';

// Recap cards on a phone (375 / 390 / 430, plus 375 dark), on the backend-free demo.
// Owner report: half-width cards wrapped two-word titles ("Morning reset", "Call home")
// because the done mark sat beside the title and took its width.

test.describe('Recap half-width cards @phone', () => {
  test('a short task title stays on one line; its done mark sits by the time', async ({ page }) => {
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
      const [s, t] = [(await status.boundingBox())!, (await title.boundingBox())!];
      expect(s.y + s.height, 'done mark is above the title, in the header').toBeLessThanOrEqual(t.y + 1);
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

    // The sticker sits left of the card's time and the title text, never over them.
    const time = card.locator('span.tabular-nums').first();
    const [sb, tb] = [(await cardSticker.boundingBox())!, (await time.boundingBox())!];
    expect(sb.x + sb.width, 'sticker ends before the time').toBeLessThanOrEqual(tb.x + 2);

    // Mini cards, when the demo day has them: a 32px sticker beside the time, inside the card.
    const mini = stream.getByTestId('recap-mini-card').first();
    if (await mini.count()) {
      await mini.scrollIntoViewIfNeeded();
      const miniSticker = mini.getByTestId('recap-sticker');
      expect(await miniSticker.evaluate((el) => (el as HTMLElement).offsetWidth)).toBe(32);
      const [mb, sbb] = [(await mini.boundingBox())!, (await miniSticker.boundingBox())!];
      expect(sbb.x).toBeGreaterThanOrEqual(mb.x - 2);
      expect(sbb.x + sbb.width).toBeLessThanOrEqual(mb.x + mb.width + 2);
    }

    // One rubber-stamp date, fully on screen.
    const stamp = page.getByTestId('recap-stamp');
    await expect(stamp).toHaveCount(1);
    await stamp.scrollIntoViewIfNeeded();
    await expect(page.getByTestId('recap-stamp-date')).toHaveText(/\S/);
    const vw = page.viewportSize()!.width;
    const stampBox = (await stamp.boundingBox())!;
    expect(stampBox.x).toBeGreaterThanOrEqual(0);
    expect(stampBox.x + stampBox.width).toBeLessThanOrEqual(vw);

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
});
