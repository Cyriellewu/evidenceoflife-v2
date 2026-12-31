import { test, expect, type Page } from '@playwright/test';
import { openStress, STRESS, taskTitle } from './support/stress';

// A narrow, tall desktop window (owner's "vertical Mac window", 2026-12-31):
// the Day header must keep whole words, and task titles must keep their width.
// 620 is the phone layout (below 768); 800 is a narrow desktop that shows one
// Plan pane at a time; 1100 keeps two columns with the meta under each title.

async function headerChecks(page: Page) {
  const header = page.getByTestId('today-header');
  await expect(header).toBeVisible();
  // The month sits on one line: its box is no taller than one line of its own text.
  const month = page.getByTestId('today-month');
  const { height, lineHeight } = await month.evaluate((el) => ({
    height: el.getBoundingClientRect().height,
    lineHeight: parseFloat(getComputedStyle(el).lineHeight),
  }));
  expect(height, 'month on one line').toBeLessThan(lineHeight * 1.5);
  // Nothing visible in the header is set to cut with an ellipsis.
  const ellipsized = await header.evaluate((root) =>
    [root, ...Array.from(root.querySelectorAll<HTMLElement>('*'))]
      .filter((el) => el.getClientRects().length > 0 && getComputedStyle(el).textOverflow === 'ellipsis')
      .map((el) => el.textContent?.trim() ?? el.tagName),
  );
  expect(ellipsized, 'ellipsis in the Day header').toEqual([]);
  // The Tasks / Recap words never overlap the date.
  const toggle = page.getByTestId('today-mode-switch');
  if (await toggle.isVisible()) {
    const t = (await toggle.boundingBox())!;
    const m = (await month.boundingBox())!;
    const overlap = t.x < m.x + m.width && m.x < t.x + t.width && t.y < m.y + m.height && m.y < t.y + t.height;
    expect(overlap, 'switch overlaps the month').toBe(false);
  }
}

async function titleWidths(page: Page) {
  for (const title of [STRESS.longEn, STRESS.longZh, STRESS.stepsTask]) {
    const box = (await taskTitle(page, title).boundingBox())!;
    expect(box.width, `"${title}" title width`).toBeGreaterThanOrEqual(120);
  }
}

for (const width of [620, 800, 1100]) {
  test.describe(`narrow tall window ${width}x1000`, () => {
    test.use({ viewport: { width, height: 1000 } });

    test('Day header keeps whole words and task titles keep their width', async ({ page }) => {
      await openStress(page);
      await headerChecks(page);
      await titleWidths(page);
    });
  });
}

test.describe('narrow desktop 800x1000: one Plan pane at a time', () => {
  test.use({ viewport: { width: 800, height: 1000 } });

  test('Tasks / Timeline / Recap in the header switches the pane', async ({ page }) => {
    await openStress(page);
    const canvas = page.getByTestId('plan-timeline-canvas');
    await expect(canvas).toBeHidden();
    await page.getByTestId('today-mode-toggle-timeline').click();
    await expect(canvas).toBeVisible();
    await expect(taskTitle(page, STRESS.longEn)).toBeHidden();
    // The timeline takes the column, not a third of it.
    const box = (await canvas.boundingBox())!;
    expect(box.width).toBeGreaterThan(500);
    await page.getByTestId('today-mode-toggle-plan').click();
    await expect(taskTitle(page, STRESS.longEn)).toBeVisible();
    // Nothing on the page runs past the right edge.
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

test.describe('wide desktop 1440x900 keeps two columns', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('list and timeline side by side, no Timeline word', async ({ page }) => {
    await openStress(page);
    await expect(page.getByTestId('plan-timeline-canvas')).toBeVisible();
    await expect(taskTitle(page, STRESS.longEn)).toBeVisible();
    await expect(page.getByTestId('today-mode-toggle-timeline')).toHaveCount(0);
  });
});
