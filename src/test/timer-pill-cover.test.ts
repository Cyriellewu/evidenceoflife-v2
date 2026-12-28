import { afterEach, describe, expect, it } from 'vitest';
import { isPillCovered } from '@/lib/timerPillCover';
import { timerInkFor } from '@/lib/timerInk';

// pm audit #3 / #4: the pill drew over sheets and the composer "+" row, and
// changed colour between Day › Tasks and every other page.
describe('timer pill cover', () => {
  afterEach(() => { document.body.innerHTML = ''; });

  it('is clear with nothing open, and with a closed sheet still mounted', () => {
    expect(isPillCovered()).toBe(false);
    document.body.innerHTML = '<div role="dialog" data-state="closed"></div>';
    expect(isPillCovered()).toBe(false);
  });

  it('steps aside for an open sheet, dialog, drawer or the composer "+" row', () => {
    for (const html of [
      '<div role="dialog" data-state="open"></div>',
      '<div role="alertdialog" data-state="open"></div>',
      '<div data-vaul-drawer data-state="open"></div>',
      '<div data-testid="composer-options"></div>',
    ]) {
      document.body.innerHTML = html;
      expect(isPillCovered(), html).toBe(true);
    }
  });

  it('does not step aside for the focus card it opens (a dialog without data-state)', () => {
    document.body.innerHTML = '<section role="dialog" data-testid="focus-panel"></section>';
    expect(isPillCovered()).toBe(false);
  });
});

describe('timer ink', () => {
  it('is one colour per task, whatever page asks', () => {
    const todo = { id: 'stress-todo-1-2026-04-08', title: 'Integration round interview with the platform team', tags: ['interview'] };
    const ink = timerInkFor(todo);
    expect(ink).toMatch(/^#|hsl|var\(/);
    expect(timerInkFor({ ...todo })).toBe(ink);
  });
});
