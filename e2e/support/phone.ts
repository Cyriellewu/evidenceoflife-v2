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
