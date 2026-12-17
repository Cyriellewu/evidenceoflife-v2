import { test, expect, type Page } from '@playwright/test';

// The focus timer chip follows the user to every page while a timer runs.
test.use({ viewport: { width: 390, height: 844 } });

const chips = (page: Page) => page.locator('[data-floating-timer]:visible');

async function openDemo(page: Page) {
  await page.goto('/demo-app');
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
}

// The Tasks | Timeline | Recap switcher rests collapsed as one pill; tap it to open the full control.
async function expandDock(page: Page) {
  const dock = page.getByTestId('today-switcher-dock');
  await expect(dock).toHaveAttribute('data-state', 'collapsed');
  await page.getByTestId('today-switcher-chip').click();
  await expect(dock).toHaveAttribute('data-state', 'expanded');
  await page.waitForTimeout(350);
}

// Upcoming is no nav row: it is the entry at the top of Plan on Day. From Day the
// entry is tapped directly; from anywhere else the drawer goes to Day first.
async function goTo(page: Page, name: string) {
  const entry = page.getByTestId('plan-shortcuts').getByRole('button', { name: 'Upcoming' });
  if (name === 'Upcoming' && await entry.isVisible()) { await entry.click(); return; }
  await page.getByRole('button', { name: 'Open menu' }).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('dialog').getByText(name === 'Upcoming' ? 'Day' : name, { exact: true }).first().click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  if (name === 'Upcoming') await entry.click();
}

// The default (sheet) layout starts the timer without covering the page: the
// row lights up and the pill appears.
async function startTimerAndMinimize(page: Page) {
  await expandDock(page);
  await page.getByTestId('today-switcher-dock').getByText('Tasks', { exact: true }).click();
  await page.getByTestId('task-timer-button').last().click();
  await expect(chips(page)).toHaveCount(1);
  await expect(page.getByTestId('focus-panel')).toHaveCount(0);
}

test.describe('global timer chip (390x844)', () => {
  test('no chip anywhere while idle', async ({ page }) => {
    await openDemo(page);
    await expect(chips(page)).toHaveCount(0);
    for (const name of ['Calendar', 'Map']) {
      await goTo(page, name);
      await expect(chips(page)).toHaveCount(0);
    }
  });

  test('one chip follows a running timer to Calendar, Library, Upcoming and Map', async ({ page }) => {
    await openDemo(page);
    await startTimerAndMinimize(page);
    await expect(chips(page)).toHaveCount(1);
    for (const name of ['Upcoming', 'Calendar', 'Notes', 'Map']) {
      await goTo(page, name);
      await expect(chips(page), `chip on ${name}`).toHaveCount(1);
      // Fully on screen, and the same pill as on Day (no round bubble; pm-05).
      // Poll: the app shell slides back from the open nav drawer after navigating.
      await expect.poll(async () => {
        const box = await chips(page).first().boundingBox();
        return !!box && box.x >= 0 && box.x + box.width <= 390 && box.y + box.height <= 844;
      }, { message: `chip on screen on ${name}` }).toBe(true);
      await expect(chips(page).first()).not.toHaveAttribute('data-compact');
      // elapsed time with a unit, not a clock time (pm-15)
      await expect(chips(page).first()).toContainText(/\d+(s|m)\b/);
    }
  });

  test('chip sits above the Recap composer and dock without covering them', async ({ page }) => {
    await openDemo(page);
    await startTimerAndMinimize(page);
    await expandDock(page);
    await page.getByTestId('today-switcher-dock').getByText('Recap', { exact: true }).click();
    const chip = chips(page).first();
    await expect(chip).toBeVisible();
    const chipBox = (await chip.boundingBox())!;
    const composer = (await page.getByPlaceholder('What happened?').boundingBox())!;
    const dock = (await page.getByTestId('today-switcher-dock').boundingBox())!;
    expect(chipBox.y + chipBox.height).toBeLessThanOrEqual(composer.y + 1);
    expect(chipBox.y + chipBox.height).toBeLessThanOrEqual(dock.y + 1);
  });

  test('tapping the chip on another page expands it into the timer sheet', async ({ page }) => {
    await openDemo(page);
    await startTimerAndMinimize(page);
    await goTo(page, 'Calendar');
    await chips(page).first().click({ position: { x: 40, y: 22 } });
    await expect(page.getByTestId('focus-panel')).toBeVisible();
    await expect(page.getByTestId('focus-ring-progress')).toBeVisible();
    await page.mouse.click(195, 200);
    await expect(page.getByTestId('focus-panel')).toHaveCount(0);
    await expect(chips(page)).toHaveCount(1);
  });

  test('a running sub-step timer gets its own capsule in Plan and on other pages', async ({ page }) => {
    await openDemo(page);
    await expandDock(page);
    await page.getByTestId('today-switcher-dock').getByText('Tasks', { exact: true }).click();
    const card = page.getByTestId('plan-task-card').filter({ has: page.locator('p[title]') }).first();
    await card.getByRole('button', { name: 'Expand steps' }).click();
    await card.getByRole('button', { name: 'Start step timer' }).first().click();
    await card.getByRole('button', { name: 'Collapse steps' }).click();
    const capsule = page.getByTestId('step-timer-capsule');
    await expect(capsule).toHaveCount(1);
    await expect(capsule.locator('[data-floating-timer]')).toBeVisible();
    await goTo(page, 'Calendar');
    await expect(capsule).toHaveCount(1);
    await expect(capsule.locator('[data-floating-timer]')).toBeVisible();
  });
});
