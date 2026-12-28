import { test, expect, type Locator, type Page } from '@playwright/test';
import { pickTodayPane } from './support/phone';

// Real-geometry checks for the Tasks card (task header + attached steps) on
// phone-sized touch viewports. Class-name assertions cannot catch overflow,
// overlap or tap-target problems, so these measure layout in a real browser.
const LONG_EN = 'Integration round with the payments team about reconcile flows and refunds'; // 73 chars
const LONG_ZH = '整理逐字稿并同步给所有相关同事确认细节'; // 19 CJK chars (~38 columns wide)
// Header row bound: title (the 73-char title is four 22px lines at 375px; it wraps, never clamps) + up to two meta lines (20px each) + gap + 28px padding = ~162px; allow slack.
const MAX_ROW_HEIGHT = 180;

for (const vp of [{ width: 390, height: 844 }, { width: 375, height: 667 }]) {
  test.describe(`Tasks card layout (${vp.width}x${vp.height})`, () => {
    test.use({ viewport: vp, isMobile: true, hasTouch: true });

    async function openTasks(page: Page) {
      await page.goto('/demo-app');
      await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
      await pickTodayPane(page, 'Tasks');
      await expect(page.getByText('Draft project notes').first()).toBeVisible();
    }

    function card(page: Page) {
      return page.getByTestId('plan-task-card').filter({ has: page.locator('p[title]') }).first();
    }

    async function rename(page: Page, from: string, to: string) {
      await page.locator(`p[title="${from}"]`).first().click();
      const input = page.locator('input[class*="font-serif"]').first();
      await expect(input).toBeVisible();
      await input.fill(to);
      await input.press('Enter');
      await expect(page.locator(`p[title="${to}"]`).first()).toBeVisible();
    }

    async function noPageOverflow(page: Page) {
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    }

    /** Number of visual lines the meta children occupy (centres clustered within 8px). */
    async function metaLineCount(meta: Locator) {
      return meta.evaluate((el) => {
        const centres = Array.from(el.querySelectorAll('*'))
          .filter((n) => n.children.length === 0)
          .map((n) => n.getBoundingClientRect())
          .filter((r) => r.width > 0 && r.height > 0)
          .map((r) => r.top + r.height / 2)
          .sort((a, b) => a - b);
        let lines = 0;
        let last = -Infinity;
        for (const c of centres) { if (c - last > 8) lines += 1; last = c; }
        return lines;
      });
    }

    for (const [label, longTitle] of [['long English', LONG_EN], ['CJK', LONG_ZH]] as const) {
      test(`${label} title wraps in full (no ellipsis), clear of the timer, no chevron column, meta at most two lines`, async ({ page }) => {
        await openTasks(page);
        await rename(page, 'Draft project notes', longTitle);
        const c = card(page);
        const title = c.locator(`p[title="${longTitle}"]`);
        const t = (await title.boundingBox())!;
        // Wraps in full: nothing is clipped (no line-clamp / ellipsis), and it stays a few lines.
        expect(await title.evaluate((el) => el.scrollHeight <= el.clientHeight + 1)).toBe(true);
        expect(t.height).toBeLessThan(90);
        // Owner 2026-12-28: no chevron column beside the title; the step toggle is on the meta line.
        const timer = (await c.getByTestId('task-timer-button').last().boundingBox())!;
        const expandCount = await c.getByRole('button', { name: 'Expand steps' }).count();
        await expect(c.getByTestId('plan-task-meta').getByRole('button', { name: 'Expand steps' })).toHaveCount(expandCount);
        expect(t.x + t.width).toBeLessThanOrEqual(timer.x + 0.5);
        expect(timer.x + timer.width).toBeLessThanOrEqual(vp.width);
        const meta = c.getByTestId('plan-task-meta');
        expect(await metaLineCount(meta)).toBeLessThanOrEqual(2);
        const header = (await c.locator('[draggable]').first().boundingBox())!;
        expect(header.height).toBeLessThanOrEqual(MAX_ROW_HEIGHT);
        await noPageOverflow(page);
      });
    }

    test('a running step timer shows on the collapsed parent, unobstructed, and ticks', async ({ page }) => {
      await openTasks(page);
      const c = card(page);
      await c.getByRole('button', { name: 'Expand steps' }).click();
      await c.getByRole('button', { name: 'Start step timer' }).first().click();
      await c.getByRole('button', { name: 'Collapse steps' }).click();
      const badge = c.getByTestId('plan-task-step-running');
      await expect(badge).toBeVisible();
      const box = (await badge.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(vp.width);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(vp.height);
      const hit = await badge.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return !!top && (top === el || el.contains(top));
      });
      expect(hit).toBe(true);
      const before = await badge.innerText();
      await page.waitForTimeout(1300);
      expect(await badge.innerText()).not.toBe(before);
      await noPageOverflow(page);
    });

    test('expanded step rows are 44px tap targets with body-size text, inside the card', async ({ page }) => {
      await openTasks(page);
      const c = card(page);
      await c.getByRole('button', { name: 'Expand steps' }).click();
      const rows = c.getByTestId('plan-task-steps').locator('.group\\/step');
      await expect(rows).toHaveCount(3);
      for (let i = 0; i < 3; i += 1) {
        expect((await rows.nth(i).boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
      const size = await c.getByText('Write the intro').evaluate((el) => parseFloat(getComputedStyle(el.closest('button')!).fontSize));
      expect(size).toBeGreaterThanOrEqual(15);
      const cardBox = (await c.boundingBox())!;
      const panelBox = (await c.getByTestId('plan-task-steps').boundingBox())!;
      expect(panelBox.y + panelBox.height).toBeLessThanOrEqual(cardBox.y + cardBox.height + 0.5);
      await noPageOverflow(page);
    });
  });
}
