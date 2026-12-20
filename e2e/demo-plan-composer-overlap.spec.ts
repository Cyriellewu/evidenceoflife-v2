import { test, expect, type Page } from '@playwright/test';

// Desktop: the fixed "Add a task..." composer has no fill, so the task list
// must end above it. Rows used to scroll underneath and show through the
// + / placeholder / mic (owner report, light mode, Evening's last task).

/** Task rows whose visible (pane-clipped) part reaches into the composer. */
async function rowsUnderComposer(page: Page) {
  return page.evaluate(() => {
    const dock = document.querySelector('[data-testid="plan-task-composer-dock"]');
    const pane = [...document.querySelectorAll('[data-today-pane]')].find((el) => el.getBoundingClientRect().width > 0);
    if (!dock || !pane) return { ok: false, hits: [] as string[], rows: 0 };
    const composerTop = dock.getBoundingClientRect().top;
    const paneBox = pane.getBoundingClientRect();
    const rows = [...pane.querySelectorAll('[data-testid="plan-task-card"]')];
    const hits = rows
      .map((row) => ({ row, box: row.getBoundingClientRect() }))
      .filter(({ box }) => box.height > 0 && box.top < paneBox.bottom && box.bottom > paneBox.top)
      .filter(({ box }) => Math.min(box.bottom, paneBox.bottom) > composerTop + 0.5)
      .map(({ row }) => row.textContent?.trim().slice(0, 40) ?? '');
    return { ok: true, hits, rows: rows.length };
  });
}

for (const vp of [{ width: 1280, height: 720 }, { width: 1440, height: 900 }]) {
  test(`task rows never sit under the desktop composer (${vp.width}x${vp.height})`, async ({ page }) => {
    await page.setViewportSize(vp);
    await page.goto('/demo-app?fixture=stress');
    await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });

    const input = page.getByPlaceholder(/Add a task/i).first();
    await expect(input).toBeVisible();
    // Enough rows that the list runs past the composer.
    for (let i = 1; i <= 12; i++) {
      await input.fill(`Overlap filler ${i}`);
      await input.press('Enter');
      await expect(page.locator('p[title="Overlap filler ' + i + '"]').first()).toBeAttached();
    }
    await input.blur();

    // At rest: the list overflows, yet nothing is drawn under the composer.
    const rest = await rowsUnderComposer(page);
    expect(rest.ok).toBe(true);
    expect(rest.rows).toBeGreaterThan(10);
    expect(rest.hits).toEqual([]);

    // Scrolled to the end: the last row ends above the composer's top.
    await page.mouse.move(vp.width * 0.25, vp.height * 0.6);
    for (let i = 0; i < 20; i++) await page.mouse.wheel(0, 400);
    await expect.poll(async () => (await rowsUnderComposer(page)).hits).toEqual([]);
    const gap = await page.evaluate(() => {
      const dock = document.querySelector('[data-testid="plan-task-composer-dock"]')!;
      const pane = [...document.querySelectorAll('[data-today-pane]')].find((el) => el.getBoundingClientRect().width > 0)!;
      const rows = [...pane.querySelectorAll('[data-testid="plan-task-card"]')];
      return dock.getBoundingClientRect().top - rows[rows.length - 1].getBoundingClientRect().bottom;
    });
    expect(gap).toBeGreaterThanOrEqual(0);
  });
}
