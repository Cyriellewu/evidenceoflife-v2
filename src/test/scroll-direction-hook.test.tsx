import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useScrollDirectionState } from '@/hooks/useScrollDirectionState';

let scroller: HTMLDivElement;
function scrollTo(top: number) {
  act(() => { scroller.scrollTop = top; scroller.dispatchEvent(new Event('scroll')); });
}
function setup() {
  return renderHook(() => useScrollDirectionState(true, 'recap'));
}

beforeEach(() => {
  scroller = document.createElement('div');
  Object.defineProperty(scroller, 'scrollHeight', { value: 2000, configurable: true });
  Object.defineProperty(scroller, 'clientHeight', { value: 800, configurable: true });
  document.body.appendChild(scroller);
});
afterEach(() => { scroller.remove(); });

describe('useScrollDirectionState (dock stays collapsed until a real upward scroll)', () => {
  it('collapses after scrolling down past the threshold', () => {
    const { result } = setup();
    scrollTo(10); scrollTo(60);
    expect(result.current).toBe('collapsed');
  });

  it('stays collapsed after the finger lifts (touchend / scrollend / idle)', () => {
    const { result } = setup();
    scrollTo(10); scrollTo(120);
    act(() => {
      scroller.dispatchEvent(new Event('touchend', { bubbles: true }));
      document.dispatchEvent(new Event('touchend'));
      scroller.dispatchEvent(new Event('scrollend'));
    });
    expect(result.current).toBe('collapsed');
  });

  it('ignores small upward jitter and the overscroll bounce at the bottom', () => {
    const { result } = setup();
    scrollTo(10); scrollTo(300);
    scrollTo(290); scrollTo(282); // 18px up: below the expand threshold
    expect(result.current).toBe('collapsed');
    // Rubber-band past the end (max = 1200), then settling back.
    scrollTo(1200); scrollTo(1230); scrollTo(1200);
    expect(result.current).toBe('collapsed');
  });

  it('expands on a real upward scroll past the threshold', () => {
    const { result } = setup();
    scrollTo(10); scrollTo(300);
    scrollTo(280); scrollTo(250);
    expect(result.current).toBe('expanded');
  });
});
