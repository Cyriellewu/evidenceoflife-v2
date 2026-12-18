import { test, expect } from '@playwright/test';
import { switchToRecap } from './support/phone';
import { expectNoHorizontalOverflow } from './support/layout';

// Owner: "the details of each entry can't be recorded". A moment's note hid on the
// lines under its title (nothing on screen said so), and lines typed under the
// title in the composer were flattened into the title.

test.describe('Recap moment note @phone', () => {
  test('a note written under the title survives, shows in its own "Write a note…" line, and long notes wrap', async ({ page }) => {
    await page.goto('/demo-app');
    await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
    await switchToRecap(page);

    const composer = page.getByPlaceholder('What happened?');
    await composer.fill('好久没看过日出\n山顶很冷');
    await page.getByRole('button', { name: 'Send' }).click();

    const entry = page.getByTestId('recap-entry').filter({ hasText: '好久没看过日出' }).first();
    await expect(entry).toBeVisible();
    await expect(entry.getByText('山顶很冷')).toBeVisible();

    // Tap the words: the editor shows the title and, under it, the note in its own line.
    await entry.getByText('好久没看过日出', { exact: true }).click();
    const title = page.getByTestId('moment-edit-text');
    await expect(title).toHaveValue('好久没看过日出');
    const note = page.getByTestId('moment-edit-note');
    await expect(note).toBeVisible();
    await expect(note).toHaveValue('山顶很冷');
    const [t, n] = [(await title.boundingBox())!, (await note.boundingBox())!];
    expect(n.y, 'the note sits under the title').toBeGreaterThanOrEqual(t.y + t.height - 1);

    // A long note wraps inside the card (the field grows, nothing runs off the screen).
    const long = '山顶很冷，风很大，但是太阳出来的那一刻所有人都安静了，好久没有这样等过一件事情了。';
    await note.fill(`山顶很冷\n${long}`);
    const grown = (await note.boundingBox())!;
    expect(grown.height, 'the note field grows with a long note').toBeGreaterThan(n.height * 2);
    await expectNoHorizontalOverflow(page);
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(title).toHaveCount(0);
    await expect(entry.getByText(long)).toBeVisible();

    // Opened again, the whole note (both lines) is back in its field; Escape leaves it as it was.
    await entry.getByText('好久没看过日出', { exact: true }).click();
    await expect(page.getByTestId('moment-edit-note')).toHaveValue(`山顶很冷\n${long}`);
    await page.getByTestId('moment-edit-note').press('Escape');
    await expect(page.getByTestId('moment-edit-note')).toHaveCount(0);
  });
});
