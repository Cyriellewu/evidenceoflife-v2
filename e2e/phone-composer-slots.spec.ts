import { test, expect, type Locator, type Page } from '@playwright/test';
import { expectPlaceholderFits } from './support/layout';

// PM audit #27: one composer with its slots in a fixed order — [+] [text] [mic] [send].
// Habits and Notes gained the mic; their placeholders must still show in full
// at 375px (en and zh), as the Recap and Tasks ones do (phone-recap-empty.spec.ts).

async function open(page: Page, lang: 'en' | 'zh') {
  await page.goto(`/demo-app?fixture=stress&lang=${lang}`);
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
  const dock = page.getByTestId('today-switcher-dock');
  const tasks = dock.locator('[role=tab]').nth(0);
  if ((await tasks.getAttribute('aria-selected')) !== 'true') {
    if ((await dock.getAttribute('data-state')) === 'collapsed') await page.getByTestId('today-switcher-chip').click();
    await tasks.click();
  }
}

/** The composer's controls in DOM order: "+", text, mic, send. */
async function slots(box: Locator): Promise<string[]> {
  return box.locator('textarea, button').evaluateAll((els) => els
    .filter((el) => (el as HTMLElement).offsetParent !== null)
    .map((el) => {
      if (el.tagName === 'TEXTAREA') return 'text';
      if (el.getAttribute('data-testid') === 'composer-dictate') return 'mic';
      if (el.hasAttribute('data-send')) return 'send';
      if (el.querySelector('svg.lucide-plus')) return '+';
      return el.getAttribute('aria-label') ?? '?';
    }));
}

for (const lang of ['en', 'zh'] as const) {
  test.describe(`one composer (${lang}) @phone`, () => {
    test('Deadlines and Habits: same slots, Habits without "+", placeholders in full', async ({ page }) => {
      await open(page, lang);
      await page.getByTestId('plan-shortcuts').getByRole('button').first().click();
      let box = page.getByTestId('composer-box').filter({ visible: true }).first();
      await expect(box).toBeVisible();
      expect(await slots(box)).toEqual(['+', 'text', 'mic', 'send']);
      await expectPlaceholderFits(box.locator('textarea'));

      await page.getByRole('tab', { name: /Habits|习惯/ }).first().click();
      await expect(page.getByPlaceholder(lang === 'zh' ? '新习惯…' : 'New habit…')).toBeVisible();
      box = page.getByTestId('composer-box').filter({ visible: true }).first();
      expect(await slots(box)).toEqual(['text', 'mic', 'send']);
      await expectPlaceholderFits(box.locator('textarea'));
    });

    test('Notes: text, mic, send, placeholder in full', async ({ page }) => {
      await open(page, lang);
      await page.getByTestId('day-sticky-note').filter({ visible: true }).first().click();
      const box = page.getByTestId('notes-composer-dock').getByTestId('composer-box');
      await expect(box).toBeVisible();
      expect(await slots(box)).toEqual(['text', 'mic', 'send']);
      await expectPlaceholderFits(box.locator('textarea'));
    });
  });
}
