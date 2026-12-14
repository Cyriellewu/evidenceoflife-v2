import { act, fireEvent, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useScrollDirectionState } from '@/hooks/useScrollDirectionState';

let scroller: HTMLDivElement;
function scrollTo(top: number) {
  act(() => { scroller.scrollTop = top; scroller.dispatchEvent(new Event('scroll')); });
}
function setup(resetKey: unknown = 'recap') {
  return renderHook(({ k }) => useScrollDirectionState(true, k), { initialProps: { k: resetKey } });
}


beforeEach(() => {
  scroller = document.createElement('div');
  Object.defineProperty(scroller, 'scrollHeight', { value: 2000, configurable: true });
  Object.defineProperty(scroller, 'clientHeight', { value: 800, configurable: true });
  document.body.appendChild(scroller);
});
afterEach(() => { scroller.remove(); });

describe('useScrollDirectionState (collapsed by default, a tap expands)', () => {
  it('starts collapsed, also at scrollTop 0, and scrolling up does not expand it', () => {
    const { result } = setup();
    expect(result.current.state).toBe('collapsed');
    scrollTo(300); scrollTo(100); scrollTo(0);
    expect(result.current.state).toBe('collapsed');
  });

  it('expand() opens it; scrolling up or reaching the top keeps it open', () => {
    const { result } = setup();
    act(() => result.current.expand());
    expect(result.current.state).toBe('expanded');
    scrollTo(0);
    expect(result.current.state).toBe('expanded');
  });

  it('collapses an expanded dock on scrolling down past the threshold', () => {
    const { result } = setup();
    act(() => result.current.expand());
    scrollTo(10); scrollTo(60);
    expect(result.current.state).toBe('collapsed');
  });

  it('stays collapsed after the finger lifts, and on upward jitter / overscroll bounce', () => {
    const { result } = setup();
    act(() => result.current.expand());
    scrollTo(10); scrollTo(300);
    act(() => {
      document.dispatchEvent(new Event('touchend'));
      scroller.dispatchEvent(new Event('scrollend'));
    });
    scrollTo(200); scrollTo(100);
    scrollTo(1200); scrollTo(1230); scrollTo(1200);
    expect(result.current.state).toBe('collapsed');
  });

  it('collapses on pane change (resetKey) and on collapse()', () => {
    const { result, rerender } = setup('list');
    act(() => result.current.expand());
    rerender({ k: 'timeline' });
    expect(result.current.state).toBe('collapsed');
    act(() => result.current.expand());
    act(() => result.current.collapse());
    expect(result.current.state).toBe('collapsed');
  });

  it('collapses on a tap outside the dock but not inside it', () => {
    const dock = document.createElement('div');
    dock.setAttribute('data-testid', 'today-switcher-dock');
    const inside = document.createElement('button');
    dock.appendChild(inside);
    document.body.append(dock);
    const { result } = setup();
    act(() => result.current.expand());
    fireEvent.pointerDown(inside);
    expect(result.current.state).toBe('expanded');
    fireEvent.pointerDown(document.body);
    expect(result.current.state).toBe('collapsed');
    dock.remove();
  });
});
