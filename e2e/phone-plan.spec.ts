import { test, expect } from '@playwright/test';
import {
  checkAll,
  expectHeightAtMost,
  expectMaxLines,
  expectNoHorizontalOverflow,
  expectNoOverlap,
  expectNotClipped,
  expectTapTarget,
  settle,
} from './support/layout';
import { pickTodayPane } from './support/phone';
import { openStress, shot, STRESS, taskMeta, taskRow, taskTitle } from './support/stress';

// Phone matrix (375 / 390 / 430, plus 375 dark) on the adversarial `?fixture=stress`
// demo data. Layout invariants only: no pixel diffs, so these stay stable across fonts.
// Run a known-bug test anyway with RUN_KNOWN_BUGS=1.

const ALL_TITLES = [STRESS.longEn, STRESS.longZh, STRESS.stepsTask, STRESS.walk];

test.describe('Plan Tasks pane @phone', () => {
  test.beforeEach(async ({ page }) => {
    await openStress(page);
  });

  test('Day header keeps the full artwork and a whole date, with no menu mark beside it', async ({ page }) => {
    const header = page.getByTestId('today-header');
    await expect(header).toBeVisible();
    // The artwork is part of the page's look: the owner rejected the shrunken 54-60px capsule.
    const art = (await header.locator('img').first().boundingBox())!;
    expect(art.height, 'artwork height').toBeGreaterThanOrEqual(84);
    // The credit is a caption inside the painting, not a block under it (owner,
    // 2026-12-21), and the "Painting of the day" label is gone.
    // (No caption when the museum image failed and a bundled fallback shows.)
    const creditEl = page.getByTestId('today-artwork-credit');
    if (await creditEl.count()) {
      const credit = (await creditEl.boundingBox())!;
      expect(credit.y, 'credit inside the artwork').toBeGreaterThanOrEqual(art.y - 0.5);
      expect(credit.y + credit.height, 'credit inside the artwork').toBeLessThanOrEqual(art.y + art.height + 0.5);
    }
    await expect(header).not.toContainText('Painting of the day');
    // The month is written in full, not cut off.
    const month = page.getByTestId('today-month');
    await expect(month).toBeVisible();
    const clipped = await month.evaluate((el) => el.scrollWidth > el.clientWidth + 1);
    expect(clipped, 'month truncated').toBe(false);
    // The owner rejected a month-only header: the day numeral and weekday are back beside the month.
    await expect(header).toContainText(/Wed/);
    await expect(header).toContainText(/(^|\D)8(\D|$)/);
    // Owner: the month never sits between the day numeral and its weekday.
    // It reads December, then 17, then Thu · 2026 right under the numeral.
    const monthBox = (await month.boundingBox())!;
    const dayBox = (await header.getByText(/^8$/).first().boundingBox())!;
    const weekdayBox = (await header.getByText(/^Wed$/).first().boundingBox())!;
    expect(monthBox.y + monthBox.height, 'month above day').toBeLessThanOrEqual(dayBox.y + 2);
    expect(dayBox.y + dayBox.height, 'weekday under day').toBeLessThanOrEqual(weekdayBox.y + 2);
    // No logo/☰/doodle opener: the drawer opens by a left-edge swipe; the
    // keyboard-only button is clipped to nothing until focused.
    await expect(page.getByTestId('menu-opener-mark')).toHaveCount(0);
    expect((await page.getByTestId('mobile-menu-button').boundingBox())!.width).toBeLessThanOrEqual(1);
  });

  test('rows: nothing overflows or covers a title, and a running step reads Ongoing', async ({ page }, info) => {
    await shot(page, info, 'tasks');
    await expectNoHorizontalOverflow(page);
    await checkAll(
      [STRESS.longEn, STRESS.longZh, STRESS.stepsTask].map((title) => [
        title.slice(0, 28),
        async () => {
          const row = taskRow(page, title);
          await row.scrollIntoViewIfNeeded();
          const t = taskTitle(page, title);
          const buttons = row.locator('button:visible');
          const n = await buttons.count();
          expect(n).toBeGreaterThan(1);
          // Button 0 is the checkbox; the rest are the action column.
          for (let i = 1; i < n; i += 1) await expectNoOverlap(t, buttons.nth(i));
        },
      ]),
    );
    const row = taskRow(page, STRESS.longEn);
    await row.scrollIntoViewIfNeeded();
    await expect(row.getByText('Ongoing', { exact: true })).toBeVisible();
  });

  // Titles wrap in full now (no 2-line clamp), so the 79-char steps task is four lines at 375/390 (~162px).
  test('row meta chips fit in 2 lines and the row stays under 180px', async ({ page }) => {
    await checkAll(
      ALL_TITLES.flatMap((title): Array<[string, () => Promise<void>]> => [
        [`meta of "${title.slice(0, 24)}"`, async () => {
          const meta = taskMeta(page, title);
          await meta.scrollIntoViewIfNeeded();
          await expectMaxLines(meta, 2);
        }],
        [`height of "${title.slice(0, 24)}"`, async () => expectHeightAtMost(taskRow(page, title), 180)],
      ]),
    );
  });

  test('Reminders-style rows: a short title stays on one line, no chevron column, one quiet meta line (owner, 2026-12-28)', async ({ page }) => {
    const title = taskTitle(page, STRESS.shortMixed);
    await title.scrollIntoViewIfNeeded();
    // Measure with the real web fonts, not a fallback that is still swapping in.
    await page.evaluate(() => document.fonts.ready);
    const vw = page.viewportSize()!.width;
    // At 390px and wider the owner's "Doordash NDA 和 Immigration Form" must not wrap (it did when the
    // chevron + timer columns took ~90px). 375 (iPhone SE) is allowed to wrap if the font runs wide.
    if (vw < 390) return;
    await expectMaxLines(title, 1);
    await expectNotClipped(title);
    const row = taskRow(page, STRESS.shortMixed);
    await expect(row.getByRole('button', { name: /Expand steps|Add steps/ }).filter({ visible: true })).toHaveCount(0);
    const timer = row.getByTestId('task-timer-button');
    await expectTapTarget(timer, 44);
    await expectNoOverlap(title, timer);
    // Title is regular weight, and the row is about two lines tall (title + one meta line).
    expect(Number(await title.evaluate((el) => getComputedStyle(el).fontWeight))).toBeLessThan(600);
    const meta = taskMeta(page, STRESS.shortMixed);
    await expectMaxLines(meta, 1);
    await expectHeightAtMost(row, 64);
    // Tags are quiet text, not filled pills.
    const chip = meta.getByTestId('task-tag-chip').first();
    expect(await chip.evaluate((el) => getComputedStyle(el).backgroundColor)).toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
  });

  test('long titles wrap in full: never line-clamped or clipped with an ellipsis (owner, 2026-12-24)', async ({ page }) => {
    await checkAll(
      [STRESS.longEn, STRESS.longZh, STRESS.stepsTask].map((title) => [
        title.slice(0, 28),
        async () => {
          const t = taskTitle(page, title);
          await t.scrollIntoViewIfNeeded();
          const clamp = await t.evaluate((el) => getComputedStyle(el).webkitLineClamp);
          expect(clamp, 'title is not line-clamped').toBe('none');
          await expectNotClipped(t);
        },
      ]),
    );
  });

  test('a running step shows its elapsed time on the collapsed parent', async ({ page }) => {
    const row = taskRow(page, STRESS.longEn);
    await row.scrollIntoViewIfNeeded();
    // Elapsed time carries a unit ("45s", "12m", "1h 5m"), not a clock-like "07:04" (pm-15).
    await expect(row.getByText(/^\d+(s|m|h( \d+m)?)$/).first()).toBeVisible();
  });

  test('row action buttons meet the 44px tap target', async ({ page }) => {
    const row = taskRow(page, STRESS.stepsTask);
    await row.scrollIntoViewIfNeeded();
    // Actions only (complete, timer): the work-type chip is meta text, not a row action.
    // The step count on the meta line doubles as the steps toggle (no chevron column since
    // 2026-12-28); its hit area grows down into the row padding but cannot reach 44px
    // without covering the title, so it is held to 36px tall here.
    const buttons = row.locator('button:visible:not([data-testid="work-type-chip"]):not([data-testid="plan-task-progress"])');
    const n = await buttons.count();
    await checkAll(Array.from({ length: n }, (_, i): [string, () => Promise<void>] => [`button ${i}`, () => expectTapTarget(buttons.nth(i), 44)]));
    const toggle = (await row.getByTestId('plan-task-progress').boundingBox())!;
    expect(toggle.height, 'steps toggle height').toBeGreaterThanOrEqual(35.5);
    expect(toggle.width, 'steps toggle width').toBeGreaterThanOrEqual(44);
  });

  const STEP_TITLES = [
    'Collect every itemised receipt from the offsite',
    'Convert foreign currency lines at the booking-date rate',
    '整理所有发票并按类别分组提交给财务部门审核',
  ];

  async function expandStepsTask(page: import('@playwright/test').Page) {
    const row = taskRow(page, STRESS.stepsTask);
    await row.scrollIntoViewIfNeeded();
    await row.getByRole('button', { name: 'Expand steps' }).click();
    const wrapper = row.locator('xpath=ancestor::*[@data-testid="plan-task-card"][1]');
    await expect(wrapper.getByRole('button', { name: STEP_TITLES[0] })).toBeVisible();
    return wrapper;
  }

  test('expanded task: steps stay on screen, do not overflow, actions clear of the title', async ({ page }, info) => {
    const wrapper = await expandStepsTask(page);
    await shot(page, info, 'tasks-expanded');
    await expectNoHorizontalOverflow(page);
    await checkAll(
      STEP_TITLES.map((s) => [
        s.slice(0, 28),
        async () => {
          const stepTitle = wrapper.getByRole('button', { name: s });
          const actions = stepTitle.locator('xpath=..').locator('button:visible');
          const count = await actions.count();
          // 0 = checkbox, 1 = the title button itself; the rest are timer / time / delete.
          for (let i = 2; i < count; i += 1) await expectNoOverlap(stepTitle, actions.nth(i));
        },
      ]),
    );
  });

  test('expanded task: step titles wrap rather than truncate', async ({ page }) => {
    const wrapper = await expandStepsTask(page);
    await checkAll(
      STEP_TITLES.map((s) => [
        s.slice(0, 28),
        async () => {
          const step = wrapper.getByRole('button', { name: s });
          await expectNotClipped(step);
          await expectMaxLines(step, 2);
        },
      ]),
    );
  });

  test('collapsed Today switcher and a long composer draft stay on screen, apart, bounded', async ({ page }, info) => {
    const dock = page.getByTestId('today-switcher-dock');
    await expect(dock).toHaveAttribute('data-state', 'collapsed');
    const chip = page.getByTestId('today-switcher-chip');
    const box = page.getByTestId('composer-box');
    await expectNotClipped(chip, { allowEllipsis: true });
    await expectNoOverlap(chip, box);
    await expectTapTarget(chip, 44);
    await expectNoHorizontalOverflow(page);

    await page.locator('textarea').last().fill('A really long composer draft that goes on and on '.repeat(8));
    await settle(box);
    await shot(page, info, 'composer');
    await expectNotClipped(box, { allowEllipsis: true });
    await expectHeightAtMost(box, Math.round(page.viewportSize()!.height * 0.4));
    // While typing, the switcher folds away (it fades to opacity 0 but keeps its box under the
    // grown composer), so overlap is only meaningful at rest; assert it yielded instead.
    await expect(dock).toHaveAttribute('data-state', 'hidden');
    await expectNoHorizontalOverflow(page);
  });
});

test.describe('Plan Timeline pane @phone', () => {
  test('blocks stay inside the screen and nothing overflows', async ({ page }, info) => {
    await openStress(page);
    await pickTodayPane(page, 'Timeline');
    const blocks = page.locator('[data-plan-block="true"]');
    await expect(blocks.first()).toBeVisible();
    const vw = page.viewportSize()!.width;
    const n = await blocks.count();
    expect(n).toBeGreaterThan(2);
    for (let i = 0; i < n; i += 1) {
      const b = await blocks.nth(i).boundingBox();
      if (!b) continue;
      expect(b.x, `block ${i} starts left of the screen`).toBeGreaterThanOrEqual(-1);
      expect(b.x + b.width, `block ${i} ends right of the ${vw}px screen`).toBeLessThanOrEqual(vw + 1);
    }
    await shot(page, info, 'timeline');
    await expectNoHorizontalOverflow(page);
  });
});

test.describe('Plan Timeline pane uses the width @phone', () => {
  // Owner, real phone: "a lot of empty space on the left and on the right" and
  // short blocks cut to "好久…". Tight 38px hour rail, ~15px side insets.
  test('hour rail is tight, labels stay whole, and blocks reach near both edges', async ({ page }) => {
    await openStress(page);
    await pickTodayPane(page, 'Timeline');
    const rail = page.getByTestId('timeline-time-rail').filter({ visible: true });
    await expect(rail).toBeVisible();
    // The rail shifts ~10px while the pane's first paint and fonts land; measure the settled layout.
    await settle(rail);
    const vw = page.viewportSize()!.width;
    const railBox = (await rail.boundingBox())!;
    expect(railBox.width, 'hour rail width').toBeLessThanOrEqual(40);
    expect(railBox.x, 'rail starts near the page edge (was 21px)').toBeLessThanOrEqual(18);
    // Labels are whole and fit inside the rail.
    const label = rail.getByText('08:00', { exact: true });
    const lb = (await label.boundingBox())!;
    expect(lb.x, 'label not clipped on the left').toBeGreaterThanOrEqual(railBox.x - 0.5);
    expect(lb.x + lb.width, 'label inside the rail').toBeLessThanOrEqual(railBox.x + railBox.width + 0.5);
    // Content column starts right after the rail; widest block reaches within 16px of the right edge.
    const blocks = page.locator('[data-plan-block="true"]');
    const n = await blocks.count();
    let minRight = Infinity;
    for (let i = 0; i < n; i += 1) {
      const b = await blocks.nth(i).boundingBox();
      if (b && b.width > 0) minRight = Math.min(minRight, vw - (b.x + b.width));
    }
    expect(minRight, 'right inset of the widest block (was 21px)').toBeLessThanOrEqual(18);
    await expectNoHorizontalOverflow(page);
  });

  test('logged blocks wear the crayon grain; done blocks keep the hatch', async ({ page }) => {
    await openStress(page);
    await pickTodayPane(page, 'Timeline');
    await expect(page.locator('[data-testid="timeline-logged-grain"]').first()).toBeAttached();
    await expect(page.locator('[data-testid="timeline-done-hatch"]').first()).toBeAttached();
    // A block never wears both textures.
    const both = await page.locator('[data-plan-block="true"]').evaluateAll((els) =>
      els.filter((el) => el.querySelector('[data-testid="timeline-logged-grain"]') && el.querySelector('[data-testid="timeline-done-hatch"]')).length);
    expect(both).toBe(0);
  });

  test('Day keeps a fixed, opaque status-bar band sized by the top safe area', async ({ page }) => {
    await openStress(page);
    const scrim = page.getByTestId('safe-area-top-scrim');
    await expect(scrim).toBeAttached();
    const css = await scrim.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { position: cs.position, top: cs.top, bg: cs.backgroundColor, cls: el.className };
    });
    expect(css.position).toBe('fixed');
    expect(css.top).toBe('0px');
    expect(css.bg).not.toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
    expect(css.cls).toContain('h-[env(safe-area-inset-top)]');
  });
});

test.describe('Plan Recap pane @phone', () => {
  test('long moment text, many photos and a long place name stay inside the card', async ({ page }, info) => {
    await openStress(page);
    await pickTodayPane(page, 'Recap');
    const text = page.getByText('Long walk along the river with the whole group');
    await text.scrollIntoViewIfNeeded();
    await expect(text).toBeVisible();
    await expectNotClipped(text);
    // A photo moment writes its place once, as the print's handwritten caption (no place chip beside it).
    await expect(page.getByTestId('recap-place-chip').filter({ hasText: 'Truckee River' })).toHaveCount(0);
    const chip = page.getByTestId('photo-caption').filter({ hasText: 'Truckee River' });
    await chip.scrollIntoViewIfNeeded();
    // Owner (2026-12-18): never truncated; it wraps to two lines in the polaroid foot instead.
    await expectMaxLines(chip, 2);
    await expectNotClipped(chip);
    // The 14 stress photos fold into a collage: three prints plus a "+11" badge.
    const collage = page.getByTestId('recap-collage').filter({ has: page.getByTestId('recap-collage-more') }).first();
    await collage.scrollIntoViewIfNeeded();
    const shown = await collage.getByTestId('photo-thumb').count();
    const more = Number((await collage.getByTestId('recap-collage-more').innerText()).replace(/\D/g, ''));
    expect(shown + more).toBe(14);
    await expectNotClipped(collage);
    await shot(page, info, 'recap');
    await expectNoHorizontalOverflow(page);
  });
});
