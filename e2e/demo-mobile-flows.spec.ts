import { test, expect, type Page } from '@playwright/test';
import { openFoodFromRecap, switchToRecap, todayTab } from './support/phone';

// The visible menu button (top right) opens the drawer; the left-edge swipe does too.
async function openDrawer(page: import('@playwright/test').Page) {
  await page.getByRole('button', { name: 'Open menu' }).focus();
  await page.keyboard.press('Enter');
}

// Core daily flows on the backend-free /demo-app at a phone viewport (390x844).
// Selectors are roles and visible text; test ids are only the ones the app
// already ships (moment-edit-text, composer-below).
test.use({ viewport: { width: 390, height: 844 } });

// The Tasks | Timeline | Recap switcher rests collapsed as one pill; tap it to open the full control.
async function expandDock(page: Page) {
  const dock = page.getByTestId('today-switcher-dock');
  await expect(dock).toHaveAttribute('data-state', 'collapsed');
  await page.getByTestId('today-switcher-chip').click();
  await expect(dock).toHaveAttribute('data-state', 'expanded');
  await page.waitForTimeout(350);
}

async function openDemo(page: Page) {
  await page.goto('/demo-app');
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
}

// Upcoming is no drawer row: it is the entry at the top of Plan on Day.
async function goViaDrawer(page: Page, name: 'Day' | 'Calendar' | 'Map' | 'Upcoming') {
  await openDrawer(page);
  const drawer = page.getByRole('dialog');
  await expect(drawer).toBeVisible();
  await drawer.getByRole('button', { name: new RegExp(`^${name === 'Upcoming' ? 'Day' : name}`) }).click();
  // Choosing a destination closes the drawer.
  await expect(page.getByRole('dialog')).toHaveCount(0);
  if (name === 'Upcoming') await page.getByTestId('plan-shortcuts').getByRole('button', { name: 'Upcoming' }).click();
}

test.describe('demo mobile flows (390x844)', () => {
  test('drawer navigates to Calendar, Places and Upcoming', async ({ page }) => {
    await openDemo(page);

    await goViaDrawer(page, 'Calendar');
    await expect(page.getByText('Wednesday, Apr 8')).toBeVisible();
    await expect(page.getByText('8 events')).toBeVisible();

    await goViaDrawer(page, 'Map');
    await expect(page.getByText('Visited cities')).toBeVisible();

    await goViaDrawer(page, 'Upcoming');
    await expect(page.getByText('Deadlines', { exact: true })).toBeVisible();
    // The demo seeds sample deadlines (buildDemoDues), so the page lists them instead of the empty state.
    await expect(page.getByText('Essay draft').first()).toBeVisible();
    await expect(page.getByText('Nothing due. Type a deadline below')).toHaveCount(0);

    await goViaDrawer(page, 'Day');
    // Coming back to Plan on a phone lands on Tasks again.
    await expect(todayTab(page, 'Tasks')).toHaveAttribute('aria-selected', 'true');
  });

  test('Back from a sub-page or card stays in the app on the parent page', async ({ page }) => {
    await openDemo(page);

    // Upcoming: a "‹ Day" word top-left, and the phone's Back closes the page.
    await goViaDrawer(page, 'Upcoming');
    await expect(page.getByText('Deadlines', { exact: true })).toBeVisible();
    await expect(page.getByTestId('subpage-back')).toHaveText('Day');
    await page.goBack();
    await expect(page).toHaveURL(/\/demo-app/);
    await expect(page.getByText('Deadlines', { exact: true })).toHaveCount(0);
    await expect(page.getByTestId('plan-shortcuts')).toBeVisible();

    // The back word does the same, and leaves no extra history behind.
    await page.getByTestId('plan-shortcuts').getByRole('button', { name: 'Upcoming' }).click();
    await page.getByTestId('subpage-back').click();
    await expect(page.getByText('Deadlines', { exact: true })).toHaveCount(0);
    await expect(page.getByTestId('plan-shortcuts')).toBeVisible();

    // What to eat (a card over the Recap): Back closes the card, the Recap stays.
    await openFoodFromRecap(page);
    await page.goBack();
    await expect(page.getByTestId('food-draw-card')).toHaveCount(0);
    await expect(page).toHaveURL(/\/demo-app/);
    await expect(page.getByTestId('recap-food-entry')).toBeVisible();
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
    await switchToRecap(page);

    // "cathedral steps" is a demo moment that has a photo. Tapping its title now edits
    // the title in place, so open the full edit card from the card itself (its emoji).
    const card = page.getByTestId('recap-entry').filter({ hasText: 'cathedral steps' }).first();
    // The doodle sits by the time in the card header and opens the edit card.
    await card.getByTestId('recap-sticker').click();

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

  test('a long task title wraps to at most two lines and keeps the full title on hover', async ({ page }) => {
    await openDemo(page);
    await expandDock(page);
    await page.getByRole('tab', { name: 'Tasks', exact: true }).filter({ visible: true }).click();
    const long = 'AI Coding Interview Prep and then review the whole system design notebook again tonight before bed and after dinner';
    const composer = page.getByPlaceholder(/Add a task/i).first();
    await composer.fill(long);
    await composer.press('Enter');
    const title = page.locator('p[title]').filter({ hasText: long }).first();
    await expect(title).toBeVisible();
    const short = page.locator('p[title="Draft project notes"]').first();
    const [h1, h2] = [(await title.boundingBox())!.height, (await short.boundingBox())!.height];
    // Wraps instead of cutting off after a few words, but never past two lines.
    expect(h1).toBeGreaterThan(h2 * 1.5);
    expect(h1).toBeLessThanOrEqual(h2 * 2 + 2);
    await expect(title).toHaveAttribute('title', long);
    if (process.env.ROW_SHOT) await page.screenshot({ path: process.env.ROW_SHOT });
  });

  test('completing a task shows the Undo capsule above the composer, not hidden by the header', async ({ page }) => {
    await openDemo(page);
    await expandDock(page);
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

test('the public demo strip never makes the page itself scrollable', async ({ page }) => {
  await openDemo(page);
  const overflow = () => page.evaluate(() => document.scrollingElement!.scrollHeight - document.scrollingElement!.clientHeight);
  expect(await overflow()).toBeLessThanOrEqual(0);
  await goViaDrawer(page, 'Calendar');
  for (const view of ['Month', 'Week', 'Day']) {
    await page.getByRole('tab', { name: view, exact: true }).click();
    await page.waitForTimeout(300);
    expect(await overflow()).toBeLessThanOrEqual(0);
  }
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
  // Tabs with something in the bar still get it. (Map's bar holds the menu button; see demo-map-city.spec.ts.)
  await goViaDrawer(page, 'Calendar');
  await expect(page.getByTestId('mobile-top-bar')).toBeVisible();
});

test.describe('calendar switcher hides while reading (390x844)', () => {
  test('Month: scroll down hides it, a little up shows it, switching view shows it', async ({ page }) => {
    await openDemo(page);
    await goViaDrawer(page, 'Calendar');
    await page.getByRole('tab', { name: 'Month', exact: true }).click();
    const wrap = page.getByTestId('calendar-switcher-wrap');
    await expect(wrap).toHaveAttribute('data-hidden', 'false');

    // Wheel over the day list under the grid (the scroller on Month).
    const list = page.getByTestId('month-day-agenda').or(page.getByTestId('month-grid'));
    await list.first().hover();
    await page.mouse.wheel(0, 200);
    await expect(wrap).toHaveAttribute('data-hidden', 'true');
    await page.mouse.wheel(0, -20);
    await expect(wrap).toHaveAttribute('data-hidden', 'false');

    await page.mouse.wheel(0, 200);
    await expect(wrap).toHaveAttribute('data-hidden', 'true');
    // Hidden means not tappable; keyboard users can still switch.
    await page.getByRole('tab', { name: 'Week', exact: true }).focus();
    await page.keyboard.press('Enter');
    await expect(wrap).toHaveAttribute('data-hidden', 'false');
  });
});

test.describe('calendar Day and Week paging (390x844)', () => {
  async function swipeX(page: Page, from: number, to: number, y = 500) {
    // Real touch events on the calendar body.
    await page.evaluate(({ from, to, y }) => {
      const el = document.querySelector('[data-testid="calendar-body"]')!;
      const fire = (type: string, x: number) => {
        const t = new Touch({ identifier: 1, target: el, clientX: x, clientY: y });
        el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: type === 'touchend' ? [] : [t], changedTouches: [t] }));
      };
      fire('touchstart', from); fire('touchmove', (from + to) / 2); fire('touchmove', to); fire('touchend', to);
    }, { from, to, y });
  }

  test('Day: no arrows, swipe pages the day, mode stays', async ({ page }) => {
    await openDemo(page);
    await goViaDrawer(page, 'Calendar');
    await page.getByRole('tab', { name: 'Day', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Next', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Previous', exact: true })).toHaveCount(0);
    // (The demo day is not today, so the now line itself is covered in unit tests.)
    const title = await page.getByRole('heading', { level: 1 }).textContent();
    await swipeX(page, 300, 120);
    await expect(page.getByRole('heading', { level: 1 })).not.toHaveText(title!);
    await expect(page.getByRole('tab', { name: 'Day', exact: true })).toHaveAttribute('aria-selected', 'true');
  });

  test('Week: swipe pages the week and never switches the view', async ({ page }) => {
    await openDemo(page);
    await goViaDrawer(page, 'Calendar');
    await page.getByRole('tab', { name: 'Week', exact: true }).click();
    // Like Day, Week pages by swiping on phones: no arrow buttons on screen.
    await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeHidden();
    await expect(page.getByRole('button', { name: 'Previous', exact: true })).toBeHidden();
    const title = await page.getByRole('heading', { level: 1 }).textContent();
    await swipeX(page, 300, 120);
    await expect(page.getByRole('heading', { level: 1 })).not.toHaveText(title!);
    await expect(page.getByRole('tab', { name: 'Week', exact: true })).toHaveAttribute('aria-selected', 'true');
  });
});

test.describe('calendar day paging feedback (390x844)', () => {
  test('swiping an empty day changes the date header and plays the slide', async ({ page }) => {
    await openDemo(page);
    await goViaDrawer(page, 'Calendar');
    await page.getByRole('tab', { name: 'Day', exact: true }).click();
    // Far in the future: guaranteed empty.
    const title = page.locator('h1').filter({ hasText: /\d{4}/ }).first();
    const body = page.getByTestId('calendar-body');
    await expect(body).toBeVisible();
    const before = await title.textContent();
    const box = (await body.boundingBox())!;
    const y = box.y + box.height / 2;
    await page.evaluate(([x0, x1, yy]) => {
      const el = document.querySelector('[data-testid="calendar-body"]')!;
      const fire = (type: string, x: number) => {
        const t = new Touch({ identifier: 1, target: el, clientX: x, clientY: yy });
        el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: type === 'touchend' ? [] : [t], changedTouches: [t] }));
      };
      fire('touchstart', x0); fire('touchmove', (x0 + x1) / 2); fire('touchmove', x1); fire('touchend', x1);
    }, [300, 120, y] as const);
    await expect(page.getByTestId('calendar-page')).toHaveAttribute('data-slide', 'left');
    await expect(title).not.toHaveText(before!);
  });
});
