import { describe, expect, it } from 'vitest';
import { nextPane, shouldSwitch } from '@/lib/todayPaneSwipe';

describe('today pane swipe', () => {
  it('moves along Tasks, Timeline, Recap and stops at the ends', () => {
    expect(nextPane('list', -80)).toBe('timeline');
    expect(nextPane('timeline', -80)).toBe('recap');
    expect(nextPane('recap', -80)).toBeNull();
    expect(nextPane('recap', 80)).toBe('timeline');
    expect(nextPane('list', 80)).toBeNull();
  });

  it('needs a mostly horizontal drag that is long or fast enough', () => {
    expect(shouldSwitch(-80, 10, 300)).toBe(true);
    expect(shouldSwitch(-40, 4, 60)).toBe(true);
    expect(shouldSwitch(-40, 4, 400)).toBe(false);
    expect(shouldSwitch(-80, 70, 300)).toBe(false);
    expect(shouldSwitch(-5, 0, 20)).toBe(false);
  });
});
