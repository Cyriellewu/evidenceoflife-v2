import { test, expect } from '@playwright/test';
import { switchToRecap } from './support/phone';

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

    await switchToRecap(page);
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
    await expect(page.getByTestId('recap-notes-toggle')).toHaveCount(0);
    await expect(page.getByText('07:48 → 08:18', { exact: true })).toHaveCount(0);
    await page.getByText('Draft project notes', { exact: true }).last().click();
    await expect(page.getByText('07:48 → 08:18', { exact: true })).toBeVisible();

    const title = 'Check for career fair and cancel handshake registration before the deadline';
    // The task editor is one box: the title input, then the note line under it.
    const titleInput = page.getByTestId('recap-todo-note-input').locator('xpath=preceding-sibling::input');
    await titleInput.fill(title);
    await titleInput.press('Enter');

    const titleNode = page.getByText(title, { exact: true });
    await expect(titleNode).toBeVisible();
    const layout = await titleNode.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      return {
        height: rect.height,
        width: rect.width,
        left: rect.left,
        right: rect.right,
        viewportWidth: window.innerWidth,
        pageWidth: document.documentElement.scrollWidth,
        whiteSpace: window.getComputedStyle(element).whiteSpace,
      };
    });

    expect(layout.whiteSpace).toBe('normal');
    expect(layout.height).toBeGreaterThan(20);
    // A photo card sets the caption beside the print, so the title starts right of it but keeps a readable column.
    expect(layout.left).toBeLessThan(260);
    expect(layout.width).toBeGreaterThan(100);
    expect(layout.right).toBeLessThanOrEqual(layout.viewportWidth);
    expect(layout.pageWidth).toBe(layout.viewportWidth);

    // Phone layout C: no hour ruler (no spine); every line writes its own time in the margin and carries a sticker.
    await expect(page.getByTestId('recap-ruler')).toHaveCount(0);
    // (The sidebar's pen-line edge is a wavy line too; only the recap page itself must have none.)
    await expect(page.locator('[data-testid="doodle-wavy-line"]:not(aside *)')).toHaveCount(0);
    const stickerCount = await page.getByTestId('recap-sticker').count();
    expect(stickerCount).toBeGreaterThan(0);
    const axisX = 65;

    await expect(page.getByTestId('recap-phase').first()).toHaveText('Morning');
    // The phase header carries a hand-drawn phase doodle, not a dot or a star/sun glyph.
    const phaseHeader = page.getByTestId('recap-phase').first().locator('xpath=..');
    await expect(phaseHeader.getByTestId('doodle-phase-icon')).toBeVisible();
    await expect(phaseHeader).not.toContainText(/[☀✦✳★]/u);
    // The section label sits flush left, in the page gutter (not indented to the content column).
    const phaseLeft = await page.getByTestId('recap-phase').first().evaluate((element) => element.getBoundingClientRect().left);
    expect(phaseLeft).toBeLessThan(axisX);
    // Layout C writes titles by hand: the handwriting face at the headline size, regular weight.
    expect(await titleNode.evaluate((element) => window.getComputedStyle(element).fontSize)).toBe('17px');
    expect(await titleNode.evaluate((element) => window.getComputedStyle(element).fontWeight)).toBe('400');
    expect(await titleNode.evaluate((element) => window.getComputedStyle(element).fontFamily)).toContain('LXGW WenKai');
    expect(await page.getByTestId('recap-phase').first().evaluate((element) => window.getComputedStyle(element).fontSize)).toBe('20px');
  });

  test('tapping a moment opens the one full editor; no inline edit controls', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 844 });
    await page.goto('/demo-app');
    await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });

    await switchToRecap(page);
    const card = page.locator('[class~="group/card"]').filter({ hasText: 'cathedral steps' }).first();
    // No second way in: no Add note link, no quick add-photo button on the card.
    await expect(card.getByTestId('recap-notes-toggle')).toHaveCount(0);
    await expect(card.getByTestId('moment-add-photo')).toHaveCount(0);
    await card.getByText('cathedral steps').first().click();

    await expect(page.getByTestId('moment-edit-text')).toBeVisible();
    await expect(page.getByTestId('recap-note-input')).toHaveCount(0);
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
    // Phone opens on Tasks; switch to Recap first.
    await page.setViewportSize({ width: 375, height: 844 });
    await page.goto('/demo-app');
    await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });

    await switchToRecap(page);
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
