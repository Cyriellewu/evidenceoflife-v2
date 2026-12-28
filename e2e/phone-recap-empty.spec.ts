import { test, expect, type Page } from '@playwright/test';
import { expectMaxLines, expectPlaceholderFits } from './support/layout';

// Owner (2026-12-28, iPhone, dark): the Recap composer read "What happene" (the
// placeholder was cut off), and the empty day was three typefaces at large sizes
// with its two actions each centred on their own, so in English the icons started
// at different x. Runs on the phone matrix (375 / 390 / 430, 375 dark), en and zh
// (`?lang=zh` keeps the demo chrome in Chinese for the visit).

const PANES = { tasks: 0, recap: 2 } as const;

/** Pick a Today pane by position (Tasks | Timeline | Recap), so it works in either language. */
async function pickPane(page: Page, pane: keyof typeof PANES) {
  const dock = page.getByTestId('today-switcher-dock');
  const tab = dock.locator('[role=tab]').nth(PANES[pane]);
  if ((await tab.getAttribute('aria-selected')) !== 'true') {
    if ((await dock.getAttribute('data-state')) === 'collapsed') {
      await page.getByTestId('today-switcher-chip').click();
      await expect(dock).toHaveAttribute('data-state', 'expanded');
    }
    await tab.click();
  }
  await expect(tab).toHaveAttribute('aria-selected', 'true');
}

async function open(page: Page, query: string) {
  await page.goto(`/demo-app?${query}`);
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
}

for (const lang of ['en', 'zh'] as const) {
  test.describe(`Recap composer and empty day (${lang}) @phone`, () => {
    test('the Recap and Tasks composer placeholders show in full', async ({ page }) => {
      await open(page, `fixture=stress&lang=${lang}`);
      await pickPane(page, 'recap');
      await expectPlaceholderFits(page.locator('.recap-dock').getByTestId('composer-box').locator('textarea'));
      await pickPane(page, 'tasks');
      await expectPlaceholderFits(page.getByPlaceholder(lang === 'zh' ? '添加任务...' : 'Add a task...').filter({ visible: true }).first());
    });

    test('the empty day is one line and two actions that share one left edge', async ({ page }) => {
      await open(page, `fixture=empty&lang=${lang}`);
      await pickPane(page, 'recap');
      const empty = page.getByTestId('recap-empty');
      await expect(empty).toBeVisible();
      const line = page.getByTestId('recap-empty-line');
      await expectMaxLines(line, 1);
      await expect(line.locator('svg'), 'no doodle underline under the line').toHaveCount(0);
      await expect(empty.locator('p'), 'no second paragraph').toHaveCount(1);

      const icons = page.getByTestId('recap-empty-icon');
      await expect(icons).toHaveCount(2);
      const [a, b] = [(await icons.nth(0).boundingBox())!, (await icons.nth(1).boundingBox())!];
      expect(Math.abs(a.x - b.x), `icons start at ${a.x} and ${b.x}`).toBeLessThanOrEqual(1);
      const labels = [page.getByTestId('recap-empty-photos'), page.getByTestId('recap-empty-voice')].map((btn) => btn.locator('span').nth(1));
      const [la, lb] = [(await labels[0].boundingBox())!, (await labels[1].boundingBox())!];
      expect(Math.abs(la.x - lb.x), `labels start at ${la.x} and ${lb.x}`).toBeLessThanOrEqual(1);
      for (const label of labels) await expectMaxLines(label, 1);
    });
  });
}
