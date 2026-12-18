import { test, expect } from '@playwright/test';
import { expectNoHorizontalOverflow, expectNotClipped, expectTapTarget } from './support/layout';
import { openStress } from './support/stress';

// Notes is a small sticky note under Day's task list (no nav row of its own).
// On every phone width, with the stress data and a long note, it wraps instead of
// cutting text, stays clear of the composer once scrolled to, and opens Notes on
// the note's own tab.

const LONG = 'Things to pack for the long weekend at the lake house with everyone';

test.describe('Day sticky note @phone', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript((title) => {
      try {
        localStorage.setItem('sticky-notes-v2', JSON.stringify([{
          id: 'e2e-note', category: 'reminder', title, created_at: '2026-04-08T09:00:00.000Z',
          items: [
            { id: 'a', text: 'Swimsuit, towel and the waterproof phone pouch from the drawer', done: false, links: [], images: [] },
            { id: 'b', text: 'Charger', done: true, links: [], images: [] },
            { id: 'c', text: 'Snacks', done: false, links: [], images: [] },
            { id: 'd', text: 'Book', done: false, links: [], images: [] },
          ],
        }]));
      } catch { /* storage unavailable */ }
    }, LONG);
    await openStress(page);
  });

  test('shows the top note whole (wrapped, "+1 more"), tap-sized and clear of the composer', async ({ page }) => {
    const sticky = page.getByTestId('day-sticky-note');
    await sticky.scrollIntoViewIfNeeded();
    await expect(sticky.getByText(LONG)).toBeVisible();
    await expect(sticky.getByText('+1 more')).toBeVisible();
    await expectNotClipped(sticky.getByText(LONG));
    await expectTapTarget(sticky, 44);
    await expectNoHorizontalOverflow(page);
    // Nothing fixed (composer, pane pill) sits over its centre.
    const hit = await sticky.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return !!top && el.contains(top);
    });
    expect(hit).toBe(true);
  });

  test('a tap opens Notes on the note\'s tab', async ({ page }) => {
    await page.getByTestId('day-sticky-note').click();
    await expect(page.getByRole('button', { name: LONG, exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reminders', exact: true })).toHaveAttribute('aria-pressed', 'true');
  });
});
