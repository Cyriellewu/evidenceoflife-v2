import { test, expect, type Page } from '@playwright/test';

// Theme coherence on /demo-app at 390x844: the page background, a Plan task's
// text and the stored choice must flip together, even when the OS prefers dark.
test.use({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' });

const SHOTS = process.env.THEME_SHOTS_DIR;

async function openDemo(page: Page) {
  await page.goto('/demo-app');
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
}

async function openSettings(page: Page) {
  await page.getByRole('button', { name: 'Open menu' }).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('dialog').getByRole('button', { name: 'Demo User' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
}

const lum = (rgb: string) => {
  const [r, g, b] = (rgb.match(/[\d.]+/g) ?? ['0', '0', '0']).slice(0, 3).map(Number);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
};
const bodyBg = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);

async function planTaskColor(page: Page, title: string) {
  const composer = page.getByPlaceholder(/Add a task/i).first();
  await composer.fill(title);
  await composer.press('Enter');
  const el = page.getByText(title, { exact: true }).first();
  await expect(el).toBeVisible();
  return el.evaluate(n => getComputedStyle(n).color);
}

async function goPlan(page: Page) {
  await page.getByRole('button', { name: 'Open menu' }).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('dialog').getByRole('button', { name: /^Day/ }).click();
  // Phone shows Tasks | Timeline | Recap; wider screens show Plan | Recap.
  const chip = page.getByTestId('today-switcher-chip');
  if (await chip.isVisible()) { await chip.click(); await page.waitForTimeout(350); } // the phone switcher rests as one pill
  await page.getByRole('tab', { name: /^(Plan|Tasks)$/ }).filter({ visible: true }).first().click();
}

for (const [choice, dark] of [['Light', false], ['Dark', true]] as const) {
  test(`${choice} persists on tap, applies to body, a Plan task and survives reload (OS prefers dark)`, async ({ page }) => {
    await openDemo(page);
    await openSettings(page);
    await page.getByRole('tab', { name: choice, exact: true }).click();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/settings-${choice.toLowerCase()}-chosen.png` });
    await expect(page.getByRole('button', { name: 'Apply' })).toHaveCount(0);

    await page.reload();
    await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('html')).toHaveClass(dark ? /dark/ : /light/);

    const bg = lum(await bodyBg(page));
    dark ? expect(bg).toBeLessThan(0.3) : expect(bg).toBeGreaterThan(0.7);

    await goPlan(page);
    const text = lum(await planTaskColor(page, `Theme check ${choice}`));
    dark ? expect(text).toBeGreaterThan(0.6) : expect(text).toBeLessThan(0.4);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/plan-${choice.toLowerCase()}.png` });
  });
}
