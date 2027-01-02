import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { pickTodayPane } from './phone';

/** Titles the `?fixture=stress` demo seeds (src/lib/demoFixture.ts). */
export const STRESS = {
  longEn: 'Integration round interview with the platform team',
  longZh: '面试准备：和平台团队讨论系统设计与集成方案的完整复习清单',
  stepsTask: 'Quarterly reimbursement paperwork for the Montgomery-Featherstonehaugh offsite',
  walk: 'Walk',
  /** Owner's real row (carried over, evening): short enough to fit one line at 390px. */
  shortMixed: 'Doordash NDA 和 Immigration Form',
} as const;

/** Open the demo with the adversarial synthetic data. */
export async function openStress(page: Page, path = '/demo-app') {
  // Explicit work types make the Work-type chip show on the two chip-heavy rows
  // (it otherwise shows only once a type is set from the row menu), so each row carries steps + status + tag + work type + progress.
  await page.addInitScript(() => {
    try {
      localStorage.setItem(
        'eol-work-type-overrides-v1',
        JSON.stringify({ 'todo:stress-todo-1-2026-04-08': 'recovery', 'todo:stress-todo-3-2026-04-08': 'errand' }),
      );
    } catch { /* storage unavailable */ }
  });
  await page.goto(`${path}${path.includes('?') ? '&' : '?'}fixture=stress`);
  await expect(page.getByText('Public demo').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
  // A phone opens Day on Recap (owner); stress specs check task rows, so move to Tasks.
  if (await page.getByTestId('today-switcher-dock').count()) await pickTodayPane(page, 'Tasks');
  // The stress task row proves the fixture loaded (and the Tasks pane is up).
  await expect(taskTitle(page, STRESS.longEn)).toBeVisible();
}

/** A task row's title element (rows are the draggable divs; the title carries a `title` attribute). */
export const taskTitle = (page: Page, title: string) => page.locator(`p[title="${title}"]`);

/** The task row (draggable card) that owns a title. */
export const taskRow = (page: Page, title: string) =>
  page.locator('div[draggable="true"]').filter({ has: taskTitle(page, title) });

/** The chips line under a task title on phone (status / tag / progress / steps). */
export const taskMeta = (page: Page, title: string) =>
  taskTitle(page, title).locator('xpath=../following-sibling::div[1]');

/**
 * Known real bugs. The test body stays in the tree; it is skipped by default
 * and runs when RUN_KNOWN_BUGS=1 so the failure can be reproduced on demand
 * (and so deleting the call, once fixed, is all it takes to start enforcing).
 */
export function knownBug(reason: string) {
  test.fixme(!process.env.RUN_KNOWN_BUGS, reason);
}

export async function shot(page: Page, info: TestInfo, name: string) {
  if (!process.env.PHONE_SHOTS) return;
  await page.screenshot({ path: `${process.env.PHONE_SHOTS}/robust-${info.project.name}-${name}.png` });
}
