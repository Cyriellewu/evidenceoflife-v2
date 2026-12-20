import { test, expect } from '@playwright/test';
import { pickTodayPane, todayTab, goViaNav } from './support/phone';

// Phones open Day on the Recap pane (owner); desktop keeps the Plan | Recap layout.
test.describe('phone (390x844)', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('opens on Recap, keeps in-session switching, and returns to Recap from another page', async ({ page }) => {
    await page.goto('/demo-app');
    await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
    const tab = (name: 'Tasks' | 'Timeline' | 'Recap') => todayTab(page, name);

    await expect(tab('Recap')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByPlaceholder(/what happened/i).filter({ visible: true }).first()).toBeVisible();

    await pickTodayPane(page, 'Timeline');
    await expect(tab('Timeline')).toHaveAttribute('aria-selected', 'true');

    // Leave Day through the drawer and come back: Recap again.
    await goViaNav(page, 'Calendar');
    await goViaNav(page, 'Day');
    await expect(tab('Recap')).toHaveAttribute('aria-selected', 'true');
  });

  test('a pane left behind by an older visit does not stick', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('plan-mobile-pane', 'timeline'));
    await page.goto('/demo-app');
    await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
    await expect(todayTab(page, 'Recap')).toHaveAttribute('aria-selected', 'true');
  });

  // Reopening the app on a phone (home-screen PWA or a browser tab) resumes the same page: the
  // JS state survives, so whatever pane was last open came back. A long time away is a fresh open.
  test('reopening the app after a long time away starts on Recap, not the Timeline left open', async ({ page }) => {
    await page.goto('/demo-app');
    await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
    await pickTodayPane(page, 'Timeline');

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
    await expect(todayTab(page, 'Timeline')).toHaveAttribute('aria-selected', 'true');

    // Back after an hour: a fresh start on Recap.
    await away(60 * 60_000);
    await expect(todayTab(page, 'Recap')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByPlaceholder(/what happened/i).filter({ visible: true }).first()).toBeVisible();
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
