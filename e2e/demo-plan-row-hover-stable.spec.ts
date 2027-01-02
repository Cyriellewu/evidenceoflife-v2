import { test, expect, type Page } from '@playwright/test';
import { openStress } from './support/stress';

// Owner report (2027-01-02): on desktop the Plan task list flickered when the
// mouse crossed it. A row revealed its work-type chip on hover and grew one
// line, the rows below moved, the pointer landed on the next row, that one grew,
// and so on. Hover must never change any row's size or position.

type Box = { id: string; y: number; h: number };

const rowBoxes = (page: Page) =>
  page.$$eval('[data-task-row]', (els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      return { id: el.getAttribute('data-task-row') ?? '', y: r.y, h: r.height };
    }),
  );

for (const width of [1440, 1100]) {
  test.describe(`desktop ${width}x900`, () => {
    test.use({ viewport: { width, height: 900 }, colorScheme: 'light' });

    test('hovering each task row in turn moves and resizes no row', async ({ page }) => {
      await openStress(page);
      await page.mouse.move(2, 2);
      const before: Box[] = await rowBoxes(page);
      expect(before.length).toBeGreaterThan(3);

      for (const row of before) {
        const box = await page.locator(`[data-task-row="${row.id}"]`).boundingBox();
        if (!box || box.y < 0 || box.y + box.height > 900) continue;
        await page.mouse.move(box.x + box.width * 0.4, box.y + box.height / 2, { steps: 3 });
        // Let any hover transition settle before measuring.
        await page.waitForTimeout(150);
        const now = await rowBoxes(page);
        for (const [i, b] of before.entries()) {
          const n = now[i];
          expect(n.id).toBe(b.id);
          expect(Math.abs(n.y - b.y), `row ${b.id} moved while hovering ${row.id}`).toBeLessThanOrEqual(1);
          expect(Math.abs(n.h - b.h), `row ${b.id} resized while hovering ${row.id}`).toBeLessThanOrEqual(1);
        }
      }
    });
  });
}

test.describe('desktop 1440x900: work type from the row menu', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('right-click › Work type › Deep shows the chip on that row', async ({ page }) => {
    await openStress(page);
    const row = page.locator('[data-task-row]').filter({ has: page.locator('p[title="Walk"]') });
    await expect(row.getByTestId('work-type-chip')).toBeHidden();
    await row.locator('p[title="Walk"]').click({ button: 'right' });
    await page.getByTestId('task-menu-work-type').hover();
    await page.getByRole('menuitem', { name: /^Deep/ }).click();
    await expect(row.getByTestId('work-type-chip')).toBeVisible();
    await expect(row.getByTestId('work-type-chip')).toContainText('Deep');
  });
});
