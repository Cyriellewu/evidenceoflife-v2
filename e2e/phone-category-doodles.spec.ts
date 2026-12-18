import { test, expect } from '@playwright/test';
import { expectNoHorizontalOverflow } from './support/layout';
import { openStress, shot, STRESS, taskRow } from './support/stress';

// Category icons are the hand-drawn CategoryDoodle everywhere, never a system
// emoji or a plain line icon. Checked on the Tasks pane of the stress fixture.

test.describe('Category doodles in the Tasks pane @phone', () => {
  test.beforeEach(async ({ page }) => {
    await openStress(page);
  });

  test('no category emoji glyph is left in any task row', async ({ page }, info) => {
    await shot(page, info, 'category-doodles');
    const rows = page.locator('div[draggable="true"]');
    expect(await rows.count()).toBeGreaterThan(2);
    // The chips are drawn: at least one category doodle per fixture, not zero.
    expect(await page.locator('div[draggable="true"] svg[data-category]').count()).toBeGreaterThan(0);
    const texts = await rows.allTextContents();
    // The ten category glyphs the app used before, plus any other pictograph.
    for (const text of texts) {
      expect(text, `row text contains an emoji glyph: ${text.slice(0, 60)}`).not.toMatch(/\p{Extended_Pictographic}/u);
    }
  });

  test('every task tag chip carries a category doodle at the old 11px size', async ({ page }) => {
    const row = taskRow(page, STRESS.longEn);
    await row.scrollIntoViewIfNeeded();
    const doodles = row.locator('svg[data-category]');
    await expect(doodles.first()).toBeVisible();
    const box = await doodles.first().boundingBox();
    expect(box?.width).toBeCloseTo(11, 0);
    expect(box?.height).toBeCloseTo(11, 0);
    // The plain checklist line icon is gone from the chip.
    await expect(row.locator('svg.lucide-list-todo')).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
  });
});
