import { test, expect } from '@playwright/test';
import { mockSignedInSupabase, SYNTHETIC_TODO_TITLES } from './support/mockSupabase';

// Signed-in (non-demo) smoke test. No real Supabase project or account: a fake
// session is seeded into localStorage and every Supabase HTTP call is
// intercepted with Playwright (see e2e/support/mockSupabase.ts).
test.describe('signed-in app with a mocked Supabase', () => {
  test('passes the auth gate and renders the main shell', async ({ page }) => {
    await mockSignedInSupabase(page);
    await page.goto('/app');

    await expect(page).toHaveURL(/\/app$/);
    await expect(page.getByPlaceholder(/Add a task/i).first()).toBeVisible({ timeout: 20_000 });
    // Real signed-in branch: not the public demo.
    await expect(page.getByText('Public demo')).toHaveCount(0);
  });

  test("today's synthetic todos are visible in Plan", async ({ page }) => {
    const mock = await mockSignedInSupabase(page);
    await page.goto('/app');

    for (const title of SYNTHETIC_TODO_TITLES) {
      await expect(page.getByText(title).first()).toBeVisible({ timeout: 20_000 });
    }
    expect(mock.calls.some((c) => c.table === 'todos' && c.method === 'GET')).toBe(true);
  });

  test('adding a task through the composer POSTs to /rest/v1/todos and shows it', async ({ page }) => {
    const mock = await mockSignedInSupabase(page);
    await page.goto('/app');

    const composer = page.getByPlaceholder(/Add a task/i).first();
    await expect(composer).toBeVisible({ timeout: 20_000 });
    await composer.fill('Synthetic: water the plants');
    await composer.press('Enter');

    await expect(page.getByText('Synthetic: water the plants', { exact: true }).first()).toBeVisible();
    await expect
      .poll(() => mock.writes.filter((c) => c.method === 'POST' && c.table === 'todos' && c.url.includes('/rest/v1/todos')).length)
      .toBeGreaterThan(0);
    const post = mock.writes.find((c) => c.method === 'POST' && c.table === 'todos');
    expect(post?.body).toMatchObject({ title: 'Synthetic: water the plants' });
  });
});
