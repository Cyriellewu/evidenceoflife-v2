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

/** On a phone, Day opens on Recap: move to Tasks before reaching for anything on the task list. */
export async function showTasksIfPhone(page: Page) {
  if (await page.getByTestId('today-switcher-dock').count()) await pickTodayPane(page, 'Tasks');
}

/** A phone opens Day on the Recap pane; specs that need Tasks or Timeline move there explicitly. */
export async function switchToRecap(page: Page) {
  await pickTodayPane(page, 'Recap');
}

/**
 * Upcoming is not a nav row: it is an entry at the top of the Plan task list on
 * Day (shown only while a deadline is open). Land on Day (the Tasks pane) and open it.
 */
export async function openFromPlan(page: Page, name: 'Upcoming') {
  await showTasksIfPhone(page);
  await page.getByTestId('plan-shortcuts').getByRole('button', { name }).click();
}

/** Notes has no nav row: it opens from the small sticky note under Day's task list. */
export async function openNotesFromDay(page: Page) {
  await showTasksIfPhone(page);
  await page.getByTestId('day-sticky-note').click();
  await expect(page.getByTestId('day-sticky-note')).toHaveCount(0);
}

/** Recap, today: the "what to eat?" margin note opens the draw card (a dialog, not a page). */
export async function openFoodFromRecap(page: Page) {
  await switchToRecap(page);
  await page.getByTestId('recap-food-entry').click();
  await expect(page.getByTestId('food-draw-card')).toBeVisible();
}

export type PhoneNavTarget = 'Day' | 'Calendar' | 'Map' | 'Notes' | 'Me' | 'Upcoming';

/**
 * Open the phone's side drawer the only visible way there is: a swipe right from
 * the left edge (owner: no ☰, doodle or logo opener). The touches go to the
 * document listeners, so specs without hasTouch can use it too; real CDP touch
 * input is covered in demo-mobile-drawer.spec.ts.
 */
export async function openDrawer(page: Page) {
  // On a sub-page, card or dialog the swipe goes back one level first (the
  // owner's rule); keep swiping, like a person would, until the drawer opens.
  await expect(async () => {
    await edgeSwipe(page);
    await expect(page.getByRole('dialog', { name: /navigation|导航/i })).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 10_000 });
}

/**
 * The phone's left-edge swipe. It means Back: one level up from a sub-page,
 * card or dialog, and the drawer only on a root page with nothing open.
 */
export async function edgeSwipe(page: Page) {
  await page.evaluate(() => {
    const fire = (type: string, x?: number, y?: number) => {
      const ev = new Event(type, { bubbles: true });
      Object.defineProperty(ev, 'touches', { value: x === undefined ? [] : [{ clientX: x, clientY: y }] });
      document.dispatchEvent(ev);
    };
    fire('touchstart', 6, 420);
    fire('touchmove', 40, 422);
    fire('touchmove', 140, 424);
    fire('touchend');
  });
}

/** Keyboard users reach the drawer through a visually hidden "Open menu" button that shows on focus. */
export async function openDrawerByKeyboard(page: Page) {
  const btn = page.getByRole('button', { name: 'Open menu' });
  await btn.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
}

/**
 * Go somewhere through the phone's side drawer (Day · Calendar · Map, then Me
 * last). Picking a line closes the drawer. Upcoming and Notes are reached from Day.
 */
export async function goViaNav(page: Page, name: PhoneNavTarget) {
  await openDrawer(page);
  const drawer = page.getByRole('dialog');
  const fromDay = name === 'Upcoming' || name === 'Notes';
  await drawer.getByRole('button', { name: fromDay ? 'Day' : name, exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // The pushed page slides back into place (html[data-nav-active] clears once it
  // settles); wait, so taps and drags measured next land where the page now is.
  await expect.poll(() => page.evaluate(() => document.documentElement.hasAttribute('data-nav-active'))).toBe(false);
  if (name === 'Upcoming') await openFromPlan(page, 'Upcoming');
  if (name === 'Notes') await openNotesFromDay(page);
}
