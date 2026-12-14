import { expect, type Page } from '@playwright/test';

type TodayPaneLabel = 'Tasks' | 'Timeline' | 'Recap';

/** A Today pane tab, found in the DOM (the collapsed switcher is inert, so it is not in the a11y tree). */
export function todayTab(page: Page, name: TodayPaneLabel) {
  return page.getByTestId('today-switcher-dock').locator('[role=tab]').filter({ hasText: new RegExp(`^${name}$`) });
}

/**
 * Pick a Today pane on a phone. The Tasks | Timeline | Recap switcher rests
 * collapsed as one chip, so open it first when needed.
 */
export async function pickTodayPane(page: Page, name: TodayPaneLabel) {
  const tab = todayTab(page, name);
  if ((await tab.getAttribute('aria-selected')) !== 'true') {
    const dock = page.getByTestId('today-switcher-dock');
    if ((await dock.getAttribute('data-state')) === 'collapsed') {
      await page.getByTestId('today-switcher-chip').click();
      await expect(dock).toHaveAttribute('data-state', 'expanded');
    }
    await tab.click();
  }
  await expect(tab).toHaveAttribute('aria-selected', 'true');
}

/** A phone opens Plan on the Tasks pane; specs that exercise Recap content move there explicitly. */
export async function switchToRecap(page: Page) {
  await pickTodayPane(page, 'Recap');
}

/** Open the left drawer (the menu button is hidden on phones; keyboard focus still reaches it) and pick a destination. */
export async function goViaDrawer(page: Page, name: 'Day' | 'Calendar' | 'Map' | 'Upcoming') {
  const btn = page.getByRole('button', { name: 'Open menu' });
  await btn.focus();
  await page.keyboard.press('Enter');
  const drawer = page.getByRole('dialog');
  await expect(drawer).toBeVisible();
  await drawer.getByRole('button', { name: new RegExp(`^${name}`) }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}
