import { test, expect, type Page } from '@playwright/test';
import { openStress } from './support/stress';

// Owner (2027-01-02): inside each section, important, work or deep tasks come
// first and shallow ones last. Display only; a drag in a section keeps the
// user's own order there.
// Stress Evening, saved order: Walk (recovery), Sign the NDA (deep), Budget
// (shallow), Doordash (work).

const EVENING_SAVED = ['Walk', 'Sign the NDA', 'Budget', 'Doordash'];
const EVENING_RANKED = ['Sign the NDA', 'Doordash', 'Walk', 'Budget'];

async function eveningTitles(page: Page) {
  return page.locator('[data-drop-segment="evening"] [data-task-row] p[title]').evaluateAll((ps) =>
    ps.map((p) => p.getAttribute('title') ?? ''),
  );
}
const startsWith = (titles: string[], prefixes: string[]) =>
  titles.length === prefixes.length && titles.every((t, i) => t.startsWith(prefixes[i]));

test.describe('desktop 1440x1000, sections', () => {
  test.use({ viewport: { width: 1440, height: 1000 } });

  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('plan-list-default', 'grouped'));
  });

  test('Evening lists deep and work first, shallow last', async ({ page }) => {
    await openStress(page);
    await expect.poll(async () => startsWith(await eveningTitles(page), EVENING_RANKED)).toBe(true);
    expect(startsWith(await eveningTitles(page), EVENING_SAVED)).toBe(false);
  });

  test('dragging a task to the top of Evening keeps it there', async ({ page }) => {
    await openStress(page);
    const rowOf = (prefix: string) =>
      page.locator('[data-drop-segment="evening"] [data-task-row]').filter({ has: page.locator(`p[title^="${prefix}"]`) });
    await rowOf('Budget').evaluate((el) => el.scrollIntoView({ block: 'center' }));
    const from = (await rowOf('Budget').boundingBox())!;
    const to = (await rowOf('Sign the NDA').boundingBox())!;
    await page.mouse.move(from.x + 60, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x + 60, from.y + from.height / 2 - 10, { steps: 3 });
    await page.mouse.move(to.x + 60, to.y + to.height / 2, { steps: 12 });
    let nudge = 0;
    await expect(async () => {
      nudge += 1;
      await page.mouse.move(to.x + 60 + (nudge % 2), to.y + to.height / 2);
      await expect(page.locator('[data-drop-segment="evening"]')).toHaveAttribute('data-drop-over', '', { timeout: 500 });
    }).toPass({ timeout: 5_000 });
    await page.mouse.up();
    await expect.poll(async () => (await eveningTitles(page))[0]).toMatch(/^Budget/);
    // The rest keep the order they were drawn in.
    expect(startsWith(await eveningTitles(page), ['Budget', 'Sign the NDA', 'Doordash', 'Walk'])).toBe(true);
  });
});
