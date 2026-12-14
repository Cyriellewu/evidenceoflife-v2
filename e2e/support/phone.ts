import { expect, type Page } from '@playwright/test';

/**
 * A phone opens Plan on the Tasks pane. Specs that exercise Recap content move
 * there explicitly through the Tasks | Timeline | Recap switcher.
 */
export async function switchToRecap(page: Page) {
  const recap = page.getByTestId('today-mode-recap');
  if ((await recap.getAttribute('aria-selected')) !== 'true') await recap.click();
  await expect(recap).toHaveAttribute('aria-selected', 'true');
}
