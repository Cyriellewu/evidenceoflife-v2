import { test, expect } from '@playwright/test';

// Smoke test for the synthetic public demo core loop. Uses only the
// backend-free /demo-app route with deterministic sample data, so it needs no
// real Supabase project (dummy VITE_* vars are injected in playwright.config).
test.describe('synthetic demo', () => {
  test('renders plan item, timeline axis, and recap evidence', async ({ page }) => {
    await page.goto('/demo-app');

    await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('Draft project notes').first()).toBeVisible();
    await expect(page.getByText('12:00').first()).toBeVisible();
    await expect(page.getByText('focused').first()).toBeVisible();
  });

  test('exposes the add-task composer', async ({ page }) => {
    await page.goto('/demo-app');
    await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
    await expect(
      page.getByPlaceholder(/Add a task/i).or(page.getByPlaceholder(/添加任务/)),
    ).toBeVisible();
  });

  test('keeps long recap titles inside the phone viewport', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 844 });
    await page.goto('/demo-app');
    await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });

    await expect(page.getByTestId('today-mode-recap')).toHaveAttribute('aria-selected', 'true');
    // The composer is a slim row with just mic and send; the photo / place /
    // tag options open from a long-press on send.
    await expect(page.getByTestId('recap-photo-action')).toHaveCount(0);
    await expect(page.getByTestId('recap-location-action')).toHaveCount(0);
    const openOptions = async () => {
      const box = await page.getByRole('button', { name: 'Send' }).filter({ visible: true }).first().locator('xpath=..').boundingBox();
      await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
      await page.mouse.down();
      await page.waitForTimeout(650);
      await page.mouse.up();
    };
    await openOptions();
    const picker = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Photo' }).click();
    const chooser = await picker;
    await expect(page.getByTestId('recap-photo-sheet')).toHaveCount(0);
    await chooser.setFiles({ name: 'too-large.png', mimeType: 'image/png', buffer: Buffer.alloc(26 * 1024 * 1024) });
    await expect(page.getByText(/File too large/)).toBeVisible();
    expect(await chooser.element().inputValue()).toBe('');
    await openOptions();
    const nextPicker = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Photo' }).click();
    await (await nextPicker).setFiles({
      name: 'retry.png', mimeType: 'image/png',
      buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64'),
    });
    const preview = page.locator('img[src^="data:image/png"]');
    await expect(preview).toBeVisible();
    await expect.poll(() => preview.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
    await preview.locator('..').getByRole('button').click();
    expect(await page.getByTestId('recap-notes-toggle').first().evaluate((element) => window.getComputedStyle(element).fontSize)).toBe('14px');
    await expect(page.getByText('07:48 → 08:18', { exact: true })).toHaveCount(0);
    await page.getByText('Draft project notes', { exact: true }).last().click();
    await expect(page.getByText('07:48 → 08:18', { exact: true })).toBeVisible();

    const title = 'Check for career fair and cancel handshake registration before the deadline';
    const titleInput = page.getByRole('textbox').last();
    await titleInput.fill(title);
    await titleInput.press('Enter');

    const titleNode = page.getByText(title, { exact: true });
    await expect(titleNode).toBeVisible();
    const layout = await titleNode.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      return {
        height: rect.height,
        left: rect.left,
        right: rect.right,
        viewportWidth: window.innerWidth,
        pageWidth: document.documentElement.scrollWidth,
        whiteSpace: window.getComputedStyle(element).whiteSpace,
      };
    });

    expect(layout.whiteSpace).toBe('normal');
    expect(layout.height).toBeGreaterThan(20);
    expect(layout.left).toBeLessThan(85);
    expect(layout.right).toBeLessThanOrEqual(layout.viewportWidth);
    expect(layout.pageWidth).toBe(layout.viewportWidth);

    // The timeline axis is the hand-drawn wavy line; its box is centred on the axis.
    const axisX = await page.getByTestId('recap-stream').getByTestId('doodle-wavy-line').first().evaluate((element) => {
      const rect = element.getBoundingClientRect();
      return rect.left + rect.width / 2;
    });
    expect(axisX).toBeLessThan(65);
    const dotCenters = await page.getByTestId('recap-stream-dot').evaluateAll((dots) =>
      dots.slice(0, 3).map((dot) => {
        const rect = dot.getBoundingClientRect();
        return rect.left + rect.width / 2;
      }),
    );
    for (const center of dotCenters) expect(Math.abs(center - axisX)).toBeLessThan(1);

    await expect(page.getByTestId('recap-phase').first()).toHaveText('Morning');
    // The phase header carries a neutral hand-drawn dot, not a star/sun glyph.
    const phaseHeader = page.getByTestId('recap-phase').first().locator('xpath=..');
    await expect(phaseHeader.getByTestId('doodle-node')).toBeVisible();
    await expect(phaseHeader).not.toContainText(/[☀✦✳★]/u);
    // The phase label sits just right of the timeline axis — it no longer needs an
    // opaque backing box to hide the line, so it must not overlap it.
    const phaseLeft = await page.getByTestId('recap-phase').first().evaluate((element) => element.getBoundingClientRect().left);
    expect(phaseLeft).toBeGreaterThan(axisX);
    expect(phaseLeft).toBeLessThan(axisX + 50);
    expect(await titleNode.evaluate((element) => window.getComputedStyle(element).fontSize)).toBe('15px');
    expect(await titleNode.evaluate((element) => window.getComputedStyle(element).fontWeight)).toBe('500');
    expect(await page.getByTestId('recap-phase').first().evaluate((element) => window.getComputedStyle(element).fontSize)).toBe('14px');
  });

  test('adding a note to a moment types it in place on the card', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 844 });
    await page.goto('/demo-app');
    await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });

    const card = page.locator('[class~="group/card"]').filter({ hasText: 'cathedral steps' }).first();
    await card.getByTestId('recap-notes-toggle').click();

    // The note is typed right under the title: no edit card or composer opens.
    const box = card.getByTestId('recap-note-input');
    await expect(box).toBeFocused();
    await expect(page.getByTestId('moment-edit-text')).toHaveCount(0);
    await page.keyboard.type('Light was soft on the stone.');
    await box.blur();

    await expect(box).toHaveCount(0);
    await expect(page.getByText('Light was soft on the stone.')).toBeVisible();
    // Photos can be added straight from the card, without opening the editor.
    await expect(page.getByTestId('moment-add-photo').first()).toBeVisible();
  });

  test('plan task expands to show its sub-steps', async ({ page }) => {
    await page.goto('/demo-app');
    await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });

    await expect(page.getByText('Draft project notes').first()).toBeVisible();
    await expect(page.getByText('Outline the sections')).toHaveCount(0);
    await page.getByRole('button', { name: 'Expand steps' }).first().click();
    await expect(page.getByText('Outline the sections')).toBeVisible();
    await expect(page.getByText('Write the intro')).toBeVisible();
    await expect(page.getByText('Tidy references')).toBeVisible();
  });

  test('adding a task through the composer lists it', async ({ page }) => {
    await page.goto('/demo-app');
    await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });

    const composer = page.getByPlaceholder(/Add a task/i).first();
    await composer.fill('Water the plants');
    await composer.press('Enter');
    await expect(page.getByText('Water the plants', { exact: true }).first()).toBeVisible();
  });

  test('adding a moment in Recap puts it in the timeline', async ({ page }) => {
    // Recap is the default pane on the phone layout.
    await page.setViewportSize({ width: 375, height: 844 });
    await page.goto('/demo-app');
    await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });

    await expect(page.getByTestId('today-mode-recap')).toHaveAttribute('aria-selected', 'true');
    const composer = page.getByPlaceholder('What happened?', { exact: true });
    await composer.fill('Walked along the river');
    // Send via the button: on touch layouts Enter inserts a newline.
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(page.getByText(/Walked along the river/).first()).toBeVisible();
  });

  test('plan timeline renders planned blocks', async ({ page }) => {
    await page.goto('/demo-app');
    await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });

    await expect(page.locator('[data-plan-block="true"]').first()).toBeVisible();
  });
});
