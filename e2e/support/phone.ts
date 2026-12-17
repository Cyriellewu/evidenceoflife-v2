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

/** Open the left drawer from the menu button (visually hidden on Day; keyboard-reachable). */
export async function openDrawer(page: Page) {
  await page.getByRole('button', { name: 'Open menu' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
}

/**
 * Upcoming and What to eat are not nav rows: they are entries at the top of the
 * Plan task list on Day. Land on Day (the Tasks pane) and open one of them.
 */
export async function openFromPlan(page: Page, name: 'Upcoming' | 'What to eat') {
  await page.getByTestId('plan-shortcuts').getByRole('button', { name }).click();
}

/** Recap, today: the "what to eat?" margin note opens the draw card (a dialog, not a page). */
export async function openFoodFromRecap(page: Page) {
  await switchToRecap(page);
  await page.getByTestId('recap-food-entry').click();
  await expect(page.getByTestId('food-draw-card')).toBeVisible();
}

/** Open the left drawer and pick a destination. Upcoming is reached from Day, not the drawer. */
export async function goViaDrawer(page: Page, name: 'Day' | 'Calendar' | 'Map' | 'Notes' | 'Upcoming') {
  await openDrawer(page);
  const drawer = page.getByRole('dialog');
  await drawer.getByRole('button', { name: new RegExp(`^${name === 'Upcoming' ? 'Day' : name}`) }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  if (name === 'Upcoming') await openFromPlan(page, 'Upcoming');
}
