import { test, expect } from '@playwright/test';
import { pickTodayPane, todayTab, goViaNav } from './support/phone';

// Phones open Plan on the Tasks pane; desktop keeps the Plan | Recap layout.
test.describe('phone (390x844)', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('opens on Tasks, keeps in-session switching, and returns to Tasks from another page', async ({ page }) => {
    await page.goto('/demo-app');
    await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
    const tab = (name: 'Tasks' | 'Timeline' | 'Recap') => todayTab(page, name);

    await expect(tab('Tasks')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByPlaceholder(/add a task/i).filter({ visible: true }).first()).toBeVisible();
    await page.screenshot({ path: '/tmp/claude-0/s/842031461968/scratchpad/plan-default/phone-default-tasks.png' });

    await pickTodayPane(page, 'Timeline');
    await expect(tab('Timeline')).toHaveAttribute('aria-selected', 'true');

    // Leave Plan through the bottom row and come back: Tasks again.
    await goViaNav(page, 'Calendar');
    await goViaNav(page, 'Day');
    await expect(tab('Tasks')).toHaveAttribute('aria-selected', 'true');
  });

  test('a pane left behind by an older visit does not stick', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('plan-mobile-pane', 'timeline'));
    await page.goto('/demo-app');
    await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
    await expect(todayTab(page, 'Tasks')).toHaveAttribute('aria-selected', 'true');
  });

  // Reopening the app on a phone (home-screen PWA or a browser tab) resumes the same page: the
  // JS state survives, so whatever pane was last open came back. A long time away is a fresh open.
  test('reopening the app after a long time away starts on Tasks, not the Recap left open', async ({ page }) => {
    await page.goto('/demo-app');
    await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
    await pickTodayPane(page, 'Recap');

    const away = async (ms: number) => {
      await page.evaluate((ms) => {
        const setVisibility = (state: 'visible' | 'hidden') => {
          Object.defineProperty(document, 'visibilityState', { configurable: true, value: state });
          document.dispatchEvent(new Event('visibilitychange'));
        };
        setVisibility('hidden');
        const realNow = Date.now.bind(Date);
        const skew = ms;
        Date.now = () => realNow() + skew;
        setVisibility('visible');
      }, ms);
    };

    // A quick trip (photo picker, camera, app switch) keeps the pane.
    await away(60_000);
    await expect(todayTab(page, 'Recap')).toHaveAttribute('aria-selected', 'true');

    // Back after an hour: a fresh start on Tasks.
    await away(60 * 60_000);
    await expect(todayTab(page, 'Tasks')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByPlaceholder(/add a task/i).filter({ visible: true }).first()).toBeVisible();
  });
});

test.describe('desktop (1280x800)', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('still opens on Plan, not Recap', async ({ page }) => {
    await page.goto('/demo-app');
    await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('today-mode-toggle-plan')).toHaveAttribute('aria-selected', 'true');
  });
});
