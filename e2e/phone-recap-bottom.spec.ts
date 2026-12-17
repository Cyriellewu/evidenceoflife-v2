import { test, expect, type Page } from '@playwright/test';
import { switchToRecap } from './support/phone';

// Owner report: at the end of the Recap day the closing "Life Replay" card sat behind the
// floating composer (its tape poked out above the pill, its text unreadable), and photos
// scrolled under a bare pill with nothing behind it.

async function openRecapStress(page: Page) {
  await page.goto('/demo-app?fixture=stress');
  await expect(
    page.getByText('Public demo').filter({ visible: true }),
  ).toBeVisible({ timeout: 20_000 });
  await switchToRecap(page);
  await expect(page.getByTestId('life-replay-story')).toHaveCount(1, {
    timeout: 20_000,
  });
}

async function scrollRecapToEnd(page: Page) {
  await page.getByTestId('life-replay-story').evaluate((el) => {
    let n: HTMLElement | null = el as HTMLElement;
    while (
      n &&
      !(
        n.scrollHeight > n.clientHeight + 1 &&
        /(auto|scroll)/.test(getComputedStyle(n).overflowY)
      )
    )
      n = n.parentElement;
    if (n) n.scrollTop = n.scrollHeight;
  });
  await page.waitForTimeout(400);
}

{
  test.describe('Recap bottom @phone', () => {
    test('the last card ends above the composer, and the composer has a page-colour backdrop', async ({
      page,
    }) => {
      await openRecapStress(page);
      // A grown composer (a long draft) must not push the last card under the pill either.
      await page
        .getByPlaceholder('What happened?')
        .fill(Array.from({ length: 8 }, (_, i) => `line ${i + 1}`).join('\n'));
      await scrollRecapToEnd(page);

      const composer = page.locator('.recap-dock').getByTestId('composer-box');
      await expect(composer).toBeVisible();
      const c = (await composer.boundingBox())!;

      // The whole Life Replay card, tape included, is clear of the composer.
      const card = page.getByTestId('life-replay-tape').locator('..');
      const k = (await card.boundingBox())!;
      const tape = (await page.getByTestId('life-replay-tape').boundingBox())!;
      expect(
        k.y + k.height,
        'Life Replay card bottom is above the composer top',
      ).toBeLessThanOrEqual(c.y);
      expect(tape.y).toBeGreaterThanOrEqual(0);

      // A backdrop sits behind the pill and the safe area, painted with the page colour.
      const backdrop = page.getByTestId('recap-dock-backdrop');
      await expect(backdrop).toHaveCount(1);
      const bg = await backdrop.evaluate(
        (el) => getComputedStyle(el).backgroundImage,
      );
      expect(bg).toContain('linear-gradient');
      const b = (await backdrop.boundingBox())!;
      expect(b.y).toBeLessThan(c.y);
      expect(b.y + b.height).toBeGreaterThanOrEqual(
        page.viewportSize()!.height - 1,
      );
      expect(b.x).toBeLessThanOrEqual(c.x);
      expect(b.x + b.width).toBeGreaterThanOrEqual(c.x + c.width);
    });
  });
}
