import { test, expect, type Locator, type Page } from '@playwright/test';

// Focus timer overlay on /demo-app: an edited end time is what gets saved, and
// every key control stays fully on screen on a small phone with long titles.

const EN_TITLE = 'Prepare the quarterly planning review deck for the whole leadership team';
const ZH_TITLE = '准备季度规划评审材料并同步给整个领导团队以及所有相关的合作伙伴负责人';

async function openDemo(page: Page) {
  await page.goto('/demo-app');
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
}

async function startTimerOnLastTask(page: Page) {
  await page.getByTestId('today-switcher-dock').getByText('Tasks', { exact: true }).click();
  await page.locator('button.h-\\[34px\\].w-\\[34px\\].rounded-full.border').last().click();
  await expect(page.getByText('Tap outside to minimize')).toBeVisible();
}

async function goTo(page: Page, name: string) {
  await page.getByRole('button', { name: 'Open menu' }).click();
  await page.getByRole('dialog').getByText(name, { exact: true }).first().click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

async function expectInViewport(page: Page, loc: Locator, label: string) {
  const vp = page.viewportSize()!;
  await expect(loc, label).toBeVisible();
  const box = (await loc.boundingBox())!;
  expect(box.x, `${label} left`).toBeGreaterThanOrEqual(-0.5);
  expect(box.y, `${label} top`).toBeGreaterThanOrEqual(-0.5);
  expect(box.x + box.width, `${label} right`).toBeLessThanOrEqual(vp.width + 0.5);
  expect(box.y + box.height, `${label} bottom`).toBeLessThanOrEqual(vp.height + 0.5);
}

test.describe('end time edit (390x844)', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  async function startForgotten(page: Page) {
    // The demo shows 8 April 2026; start the clock there so the session lands on the viewed day.
    await page.clock.install({ time: new Date(2026, 3, 8, 10, 0, 0) });
    await openDemo(page);
    await startTimerOnLastTask(page);
    await page.clock.fastForward('01:30:00');
    await page.waitForTimeout(1200);
  }

  async function expectSavedSessionShort(page: Page) {
    await page.getByTestId('today-switcher-dock').getByText('Recap', { exact: true }).click();
    const row = page.locator('li, div').filter({ hasText: /^10:00\s*Draft project notes/ }).last();
    await expect(row).toBeVisible();
    // ended at 10:40, not at "now" (11:30 = 1h 30m)
    await expect(row.getByText(/^(39|40)m$/)).toBeVisible();
    await expect(page.getByText('1h 30m', { exact: true })).toHaveCount(0);
  }

  test('editing the end inside the stop panel saves that end', async ({ page }) => {
    await startForgotten(page);
    await page.getByTitle('Stop').click();
    await page.getByText('Edit', { exact: true }).click();
    await page.getByLabel('End time').fill('10:40');
    await page.getByRole('button', { name: /Record|Complete/ }).last().click();
    await expectSavedSessionShort(page);
  });

  test('an end typed on the clock face survives minimising and is saved', async ({ page }) => {
    await startForgotten(page);
    await page.getByText(/Ends at/).click();
    await page.locator('input[type="time"]').fill('10:40');
    await page.mouse.click(195, 800); // tap outside: minimise
    await expect(page.getByText('Tap outside to minimize')).toHaveCount(0);
    await page.locator('[data-floating-timer]:visible').first().click();
    await page.getByTitle('Stop').click();
    await expect(page.getByLabel('End time')).toHaveValue('10:40');
    await page.getByRole('button', { name: /Record|Complete/ }).last().click();
    await expectSavedSessionShort(page);
  });
});

test.describe('overlay stays on screen (360x740)', () => {
  test.use({ viewport: { width: 360, height: 740 } });

  for (const [name, title] of [['en', EN_TITLE], ['zh', ZH_TITLE]] as const) {
    test(`long ${name} title: timer and stop panel fit the viewport`, async ({ page }) => {
      await openDemo(page);
      await page.getByTestId('today-switcher-dock').getByText('Tasks', { exact: true }).click();
      const composer = page.getByPlaceholder(/Add a task/i).first();
      await composer.fill(title);
      await composer.press('Enter');
      await expect(page.getByText(title).first()).toBeVisible();
      await page.locator('button.h-\\[34px\\].w-\\[34px\\].rounded-full.border').last().click();
      await expect(page.getByText('Tap outside to minimize')).toBeVisible();

      const heading = page.getByRole('heading', { level: 2 }).filter({ hasText: title.slice(0, 8) });
      await expectInViewport(page, heading, 'title');
      // the whole title is shown (no silent clamp)
      expect(await heading.evaluate(el => el.scrollHeight <= el.clientHeight + 1)).toBe(true);
      await expectInViewport(page, page.getByTestId('focus-ring-progress').locator('xpath=ancestor::*[local-name()="svg"][1]'), 'ring');
      await expectInViewport(page, page.getByText(/^\d\d:\d\d:\d\d$/).first(), 'clock');
      await expectInViewport(page, page.getByTestId('focus-stage-line'), 'stage line');
      await expectInViewport(page, page.getByRole('button', { name: 'Pause' }), 'pause');
      await expectInViewport(page, page.getByTitle('Stop'), 'stop');
      await expectInViewport(page, page.getByRole('button', { name: 'Cancel' }), 'cancel');
      await expectInViewport(page, page.getByText('Tap outside to minimize'), 'hint');

      // the stage line sits below the ring, never across its stroke
      const ring = (await page.getByTestId('focus-ring-progress').locator('xpath=ancestor::*[local-name()="svg"][1]/parent::div').boundingBox())!;
      const stage = (await page.getByTestId('focus-stage-line').boundingBox())!;
      expect(stage.y).toBeGreaterThanOrEqual(ring.y + ring.height - 1);

      await page.getByTitle('Stop').click();
      await expectInViewport(page, page.getByText('Back to timer'), 'back');
      await expectInViewport(page, page.getByTestId('stop-end-row'), 'end row');
      await expectInViewport(page, page.getByRole('slider'), 'slider');
      await expectInViewport(page, page.getByRole('button', { name: /Complete|完成/ }).last(), 'complete');
      await page.getByText('Edit', { exact: true }).click();
      await expectInViewport(page, page.getByLabel('End time'), 'end input');
      await expectInViewport(page, page.getByRole('button', { name: 'Now', exact: true }), 'now');
    });
  }

  test('a task with progress and prior time fits on every page the chip opens it from', async ({ page }) => {
    await openDemo(page);
    await startTimerOnLastTask(page);
    await page.mouse.click(180, 700);
    for (const name of ['Calendar', 'Notes', 'Deadlines', 'Map']) {
      await goTo(page, name);
      await page.locator('[data-floating-timer]:visible').first().click();
      await expect(page.getByText('Tap outside to minimize'), name).toBeVisible();
      await expectInViewport(page, page.getByTestId('focus-stage-line'), `${name} stage line`);
      await expectInViewport(page, page.getByText(/Previously/), `${name} previously`);
      await expectInViewport(page, page.getByText('Tap outside to minimize'), `${name} hint`);
      await expectInViewport(page, page.getByTitle('Stop'), `${name} stop`);
      await page.mouse.click(180, 725);
      await expect(page.getByText('Tap outside to minimize')).toHaveCount(0);
    }
  });
});
