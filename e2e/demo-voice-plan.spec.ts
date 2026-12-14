import { test, expect, type Page } from '@playwright/test';

// Speak-your-plan on the backend-free /demo-app at a phone viewport. Chromium
// cannot hear anything, so a stand-in SpeechRecognition delivers one final
// transcript right after start(); the app code from the dictate button on is real.
test.use({ viewport: { width: 390, height: 844 } });

const SPOKEN = '刚才写了一小时报告，下午四点开会，买鱼油';

async function fakeSpeech(page: Page, transcript: string) {
  await page.addInitScript((text) => {
    class FakeRecognition {
      lang = ''; continuous = false; interimResults = false;
      onresult: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      start() { setTimeout(() => this.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: text } }] }), 50); }
      stop() { this.onend?.(); }
      abort() { /* nothing to release */ }
    }
    (window as unknown as { SpeechRecognition: unknown }).SpeechRecognition = FakeRecognition;
  }, transcript);
}

test('spoken plan becomes a reviewable list, edits, and Confirm all adds it', async ({ page }) => {
  await fakeSpeech(page, SPOKEN);
  await page.goto('/demo-app');
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });

  await page.getByTestId('composer-dictate').first().click();
  await page.getByTestId('dictation-sort').click();

  // Review list: one done item and two to-dos, parsed on the device
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByText('写报告', { exact: true })).toBeVisible();
  await expect(sheet.getByText('开会', { exact: true })).toBeVisible();
  await expect(sheet.getByText('买鱼油', { exact: true })).toBeVisible();
  await expect(sheet.getByText(/Done|已完成/)).toHaveCount(1);
  await expect(sheet.getByText(/To-do|待办/)).toHaveCount(2);
  await expect(sheet.locator('input[type=time]').nth(2)).toHaveValue('16:00');

  // Remove one, edit another
  await sheet.getByRole('button', { name: /Remove|移除/ }).nth(2).click();
  await expect(sheet.getByText('买鱼油', { exact: true })).toHaveCount(0);
  await sheet.getByLabel(/Duration|时长/).nth(1).fill('45');

  await page.screenshot({ path: process.env.VOICE_SHOT ?? 'test-results/voice-plan.png' });

  await sheet.getByRole('button', { name: /Confirm all|全部确认/ }).click();
  await expect(page.getByText(/^(Added 2 items|已添加 2 项)$/)).toBeVisible();

  // The to-do is now on the Plan day: close the sheet and look for it.
  await sheet.getByRole('button', { name: 'Close' }).click();
  // The Tasks | Timeline | Recap switcher rests as one pill: tap it open first.
  await page.getByTestId('today-switcher-chip').click();
  await expect(page.getByTestId('today-switcher-dock')).toHaveAttribute('data-state', 'expanded');
  await page.waitForTimeout(350);
  await page.getByRole('tab', { name: /^(Tasks|任务)$/ }).click();
  await expect(page.getByText('开会').filter({ visible: true }).first()).toBeVisible();
  // The done item is a completed block on the timeline (the demo day is pinned to noon)
  // The Tasks | Timeline | Recap switcher rests as one pill: tap it open first.
  await page.getByTestId('today-switcher-chip').click();
  await expect(page.getByTestId('today-switcher-dock')).toHaveAttribute('data-state', 'expanded');
  await page.waitForTimeout(350);
  await page.getByRole('tab', { name: /^(Timeline|时间轴)$/ }).click();
  await expect(page.getByText('写报告').filter({ visible: true }).first()).toBeVisible();
  // ...and it wears the diagonal pencil hatching of a finished block, not a strike-through
  await expect(page.getByTestId('timeline-done-hatch').filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByTestId('doodle-strike')).toHaveCount(0);
});
