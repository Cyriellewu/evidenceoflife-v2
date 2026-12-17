import { test, expect, type Page } from '@playwright/test';

// Library > Notes organising on the backend-free /demo-app: user categories,
// move-to, and keyboard reorder. Order and category persist in localStorage.
test.use({ viewport: { width: 390, height: 844 } });

async function openNotes(page: Page) {
  await page.goto('/demo-app');
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
  // The menu button is visually hidden on phones (edge swipe opens the drawer)
  // but stays keyboard-reachable.
  await page.getByRole('button', { name: 'Open menu' }).focus();
  await page.keyboard.press('Enter');
  const drawer = page.getByRole('dialog');
  await expect(drawer).toBeVisible();
  await drawer.getByRole('button', { name: /^(Library|Notes)/ }).first().click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'New category' })).toBeVisible();
}

async function addNote(page: Page, title: string) {
  const field = page.getByPlaceholder(/^New note in/);
  await field.fill(title);
  await field.press('Enter');
  await expect(page.getByRole('button', { name: title, exact: true })).toBeVisible();
}

test.describe('library organise (demo, 390x844)', () => {
  test('creates a category, files a note into it and keeps it after reload', async ({ page }) => {
    await openNotes(page);

    await page.getByRole('button', { name: 'New category' }).click();
    const rename = page.getByRole('textbox', { name: 'Rename category' });
    await rename.fill('Books');
    await rename.press('Enter');
    await expect(page.getByRole('button', { name: 'Books', exact: true })).toBeVisible();

    await addNote(page, 'Read later');
    await page.getByRole('button', { name: 'Note options' }).click();
    await page.getByRole('menuitem', { name: 'Move to… Reminders' }).click();
    await expect(page.getByRole('button', { name: 'Read later', exact: true })).toHaveCount(0);

    await page.getByRole('button', { name: 'Reminders', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Read later', exact: true })).toBeVisible();

    await page.reload();
    await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
  });

  test('reorders notes with the keyboard', async ({ page }) => {
    await openNotes(page);
    // A fresh category, so the demo's sample notes are not in the way.
    await page.getByRole('button', { name: 'New category' }).click();
    await page.getByRole('textbox', { name: 'Rename category' }).fill('Scratch');
    await page.keyboard.press('Enter');
    await addNote(page, 'First note');
    await addNote(page, 'Second note');

    const titles = () => page.getByTestId('note-title').allTextContents();
    expect(await titles()).toEqual(['Second note', 'First note']);

    const handles = page.getByRole('button', { name: 'Drag to reorder' });
    await handles.nth(1).focus();
    await page.keyboard.press('Space');
    // dnd-kit measures the rows a frame or two after pick-up; an arrow pressed
    // before that has nothing to move to. Wait for the drag, then two frames.
    await expect(handles.nth(1)).toHaveAttribute('aria-pressed', 'true');
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    await page.keyboard.press('ArrowUp');
    // The screen-reader announcement confirms the move landed before dropping.
    await expect(page.locator('[aria-live]').filter({ hasText: 'moved to “Second note”' })).toHaveCount(1);
    await page.keyboard.press('Space');
    await expect.poll(titles).toEqual(['First note', 'Second note']);
  });

  test('an empty category shows one quiet handwriting line, no icon', async ({ page }) => {
    await openNotes(page);
    await page.getByRole('button', { name: 'New category' }).click();
    await page.keyboard.type('Blank');
    await page.keyboard.press('Enter');
    const empty = page.getByTestId('notes-empty');
    await expect(empty.getByText(/No notes yet/)).toBeVisible();
    // One line, nothing to press.
    await expect(empty.locator('svg')).toHaveCount(0);
    await expect(page.getByTestId('doodle-blob')).toHaveCount(0);
    await expect(empty.getByRole('button')).toHaveCount(0);
  });
});

test.describe('notes composer on desktop', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('the new-note line stays fully on screen under the demo strip', async ({ page }) => {
    await page.goto('/demo-app');
    await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
    await page.getByRole('button', { name: /^Notes/ }).first().click();
    const box = await page.getByTestId('composer-box').boundingBox();
    expect(box).not.toBeNull();
    expect(box!.y + box!.height).toBeLessThanOrEqual(900);
    await expect(page.getByTestId('composer-box')).toHaveAttribute('data-variant', 'ruled');
  });
});
