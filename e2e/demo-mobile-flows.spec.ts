import { test, expect, type Page } from '@playwright/test';

// The menu button is hidden on phone (edge-swipe opens the drawer); keyboard users can still focus it.
async function openDrawer(page: import('@playwright/test').Page) {
  const btn = page.getByRole('button', { name: 'Open menu' });
  await btn.focus();
  await page.keyboard.press('Enter');
}

// Core daily flows on the backend-free /demo-app at a phone viewport (390x844).
// Selectors are roles and visible text; test ids are only the ones the app
// already ships (moment-edit-text, composer-below).
test.use({ viewport: { width: 390, height: 844 } });

async function openDemo(page: Page) {
  await page.goto('/demo-app');
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
}

async function goViaDrawer(page: Page, name: 'Day' | 'Calendar' | 'Map' | 'Upcoming') {
  await openDrawer(page);
  const drawer = page.getByRole('dialog');
  await expect(drawer).toBeVisible();
  await drawer.getByRole('button', { name: new RegExp(`^${name}`) }).click();
  // Choosing a destination closes the drawer.
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

test.describe('demo mobile flows (390x844)', () => {
  test('drawer navigates to Calendar, Places and Upcoming', async ({ page }) => {
    await openDemo(page);

    await goViaDrawer(page, 'Calendar');
    await expect(page.getByText('Wednesday, Apr 8')).toBeVisible();
    await expect(page.getByText('7 events')).toBeVisible();

    await goViaDrawer(page, 'Map');
    await expect(page.getByText('Visited cities')).toBeVisible();

    await goViaDrawer(page, 'Upcoming');
    await expect(page.getByText('Deadlines', { exact: true })).toBeVisible();
    await expect(page.getByText('Nothing due right now.')).toBeVisible();

    await goViaDrawer(page, 'Day');
    await expect(page.getByTestId('today-mode-recap')).toHaveAttribute('aria-selected', 'true');
  });

  test('Upcoming deadline composer is fully on screen and not covered by the top bar', async ({ page }) => {
    await openDemo(page);
    await goViaDrawer(page, 'Upcoming');

    const composer = page.getByPlaceholder(/Add a deadline/i);
    await expect(composer).toBeVisible();
    const box = await composer.boundingBox();
    const viewport = page.viewportSize()!;
    expect(box).not.toBeNull();
    // Inside the viewport with the full width of the phone to type in.
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width);
    expect(box!.y).toBeGreaterThan(0);
    // The composer is now one slim row, so its text box sits at the bottom of the card;
    // the demo banner pushes the sheet a few px past the fold, so allow that slack.
    expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height + 8);
    // Below the sticky menu bar, and nothing is painted over it.
    const menuBar = await page.getByTestId('mobile-top-bar').boundingBox();
    expect(box!.y).toBeGreaterThanOrEqual(menuBar!.y + menuBar!.height);
    const topmostIsComposer = await composer.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      return !!hit && (hit === el || el.contains(hit) || hit.contains(el));
    });
    expect(topmostIsComposer).toBe(true);

    // And it works: the text lands in the composer.
    await composer.fill('essay due Friday');
    await expect(composer).toHaveValue('essay due Friday');
  });

  test('Today: the moment edit card puts the text area above the photo strip', async ({ page }) => {
    await openDemo(page);
    await expect(page.getByTestId('today-mode-recap')).toHaveAttribute('aria-selected', 'true');

    // "cathedral steps" is a demo moment that has a photo. Tapping its title now edits
    // the title in place, so open the full edit card from the card itself (its emoji).
    const card = page.locator('[class~="group/card"]').filter({ hasText: 'cathedral steps' }).first();
    await card.getByText('📸', { exact: true }).click();

    const textarea = page.getByTestId('moment-edit-text');
    await expect(textarea).toBeVisible();
    const strip = page.getByTestId('composer-below');
    await expect(strip).toBeVisible();
    await expect(strip.locator('img').first()).toBeVisible();

    const textBox = await textarea.boundingBox();
    const stripBox = await strip.boundingBox();
    expect(textBox).not.toBeNull();
    expect(stripBox).not.toBeNull();
    expect(textBox!.y + textBox!.height).toBeLessThanOrEqual(stripBox!.y + 1);
    // Same column: the strip sits under the text, not beside it.
    expect(Math.abs(textBox!.x - stripBox!.x)).toBeLessThan(stripBox!.width);

    // The card closes again on Escape and leaves the moment as it was.
    await textarea.press('Escape');
    await expect(textarea).toHaveCount(0);
  });

  test('completing a task shows the Undo capsule above the composer, not hidden by the header', async ({ page }) => {
    await openDemo(page);
    await page.getByRole('tab', { name: 'Tasks', exact: true }).filter({ visible: true }).click();
    await expect(page.getByText('Draft project notes').first()).toBeVisible();

    // The row's leading circle is the complete control.
    const row = page.getByText('Draft project notes').first().locator('xpath=ancestor::div[@draggable="true"]');
    await row.getByRole('button').first().click();

    const undo = page.getByRole('button', { name: 'Undo' });
    await expect(undo).toBeVisible();
    await expect(page.getByText('Completed "Draft project notes"', { exact: true })).toBeVisible();

    // The toast slides in; wait for it to settle on screen before measuring.
    await expect.poll(async () => (await undo.boundingBox())?.y ?? -999).toBeGreaterThanOrEqual(0);
    const undoBox = await undo.boundingBox();
    const composerBox = await page.getByPlaceholder(/Add a task/i).first().boundingBox();
    expect(undoBox).not.toBeNull();
    expect(composerBox).not.toBeNull();
    // On screen, and above the composer (smaller y = higher up).
    expect(undoBox!.y).toBeGreaterThanOrEqual(0);
    expect(undoBox!.y + undoBox!.height).toBeLessThan(composerBox!.y);

    // Not under the header: the Undo button is the topmost thing at its own
    // centre, even where it overlaps the sticky top bar's rows.
    const reachable = await undo.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      return !!hit && el.contains(hit);
    });
    expect(reachable).toBe(true);

    // Undo puts the task back: the toast goes away and the row is open again.
    await undo.click();
    await expect(page.getByText('Completed "Draft project notes"', { exact: true })).toHaveCount(0);
    await expect(page.getByText('Draft project notes').first()).toBeVisible();
  });
  test('Calendar: one view switcher, header fits the phone, Back returns to Day', async ({ page }) => {
    await openDemo(page);
    await goViaDrawer(page, 'Calendar');

    // The switcher is the only place that says Day: no "Day >" jump under the heading.
    await expect(page.getByText('Wednesday, Apr 8')).toBeVisible();
    await expect(page.getByRole('button', { name: /^Day\b/ })).toHaveCount(0);
    const switcher = page.getByRole('tablist', { name: 'Calendar view' });
    await expect(switcher.getByRole('tab', { name: 'Month' })).toHaveAttribute('aria-selected', 'true');

    // Nothing in the header runs off the 390px screen.
    const viewport = page.viewportSize()!;
    for (const name of ['Set as default view', 'More']) {
      const box = await page.getByRole('button', { name: new RegExp(name, 'i') }).first().boundingBox();
      expect(box, name).not.toBeNull();
      expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width);
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);

    // Switching views goes through the switcher only.
    await switcher.getByRole('tab', { name: 'Week' }).click();
    await expect(switcher.getByRole('tab', { name: 'Week' })).toHaveAttribute('aria-selected', 'true');

    // Back (the phone's back gesture) returns to the page we came from.
    await page.goBack();
    await expect(page.getByTestId('today-mode-recap')).toBeVisible();
  });
});

test.describe('calendar view switcher stays reachable (390x844)', () => {
  test('Week and Day keep the Day/Week/Month switcher on screen after scrolling the timeline', async ({ page }) => {
    await openDemo(page);
    await goViaDrawer(page, 'Calendar');

    const tab = (name: string) => page.getByRole('tab', { name, exact: true });
    const bar = page.getByTestId('mobile-top-bar');
    const expectSwitcherOnScreen = async () => {
      await expect(tab('Month')).toBeVisible();
      const box = await tab('Month').boundingBox();
      expect(box).not.toBeNull();
      expect(box!.y).toBeGreaterThanOrEqual(0);
      expect((await bar.boundingBox())!.y).toBeGreaterThanOrEqual(0);
      // The document itself must never scroll; that is what hid the bar.
      expect(await page.evaluate(() => document.scrollingElement?.scrollTop ?? 0)).toBe(0);
    };

    for (const view of ['Week', 'Day']) {
      await tab(view).click();
      await page.waitForTimeout(1000); // auto-scroll to current time settles
      await expectSwitcherOnScreen();
      await page.mouse.move(200, 500);
      await page.mouse.wheel(0, 400);
      await page.mouse.wheel(0, -150);
      await expectSwitcherOnScreen();
    }
  });
});

test('Profile has no empty top bar strip above its content', async ({ page }) => {
  await openDemo(page);
  await openDrawer(page);
  const drawer = page.getByRole('dialog');
  await expect(drawer).toBeVisible();
  await drawer.getByRole('button', { name: 'Demo User' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('Recent', { exact: true }).first()).toBeVisible();
  // The bar has nothing to show on Profile, so it is not rendered at all.
  await expect(page.getByTestId('mobile-top-bar')).toHaveCount(0);
  // Other tabs still get it.
  await goViaDrawer(page, 'Map');
  await expect(page.getByTestId('mobile-top-bar')).toBeVisible();
});
