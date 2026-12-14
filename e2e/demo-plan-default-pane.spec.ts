import { test, expect } from '@playwright/test';
import { pickTodayPane, todayTab } from './support/phone';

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

    // Leave Plan through the drawer and come back: Tasks again.
    await page.getByRole('button', { name: 'Open menu' }).focus();
    await page.keyboard.press('Enter');
    const drawer = page.getByRole('dialog');
    await drawer.getByRole('button', { name: /^Calendar/ }).click();
    await expect(drawer).toHaveCount(0);
    await page.getByRole('button', { name: 'Open menu' }).focus();
    await page.keyboard.press('Enter');
    await drawer.getByRole('button', { name: /^Day/ }).click();
    await expect(tab('Tasks')).toHaveAttribute('aria-selected', 'true');
  });

  test('a pane left behind by an older visit does not stick', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('plan-mobile-pane', 'timeline'));
    await page.goto('/demo-app');
    await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
    await expect(todayTab(page, 'Tasks')).toHaveAttribute('aria-selected', 'true');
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
