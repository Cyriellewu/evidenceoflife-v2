import { act, renderHook } from '@testing-library/react';
import { useRef, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tabFromHistoryState, useTabNavigation } from '@/hooks/useTabNavigation';
import type { TabType } from '@/types';
import { traverseHistory } from './helpers/history';

/** Index's tab state, as a hook: switch tabs, and let the hook own history + scroll. */
function useShell(enabled = true, onEdgeBack?: () => void) {
  const [activeTab, setActiveTab] = useState<TabType>('today');
  const scroller = useRef<HTMLElement>(document.createElement('main'));
  useTabNavigation({ activeTab, setActiveTab, scrollRef: scroller, enabled, onEdgeBack });
  return { activeTab, setActiveTab, scroller };
}

/** The browser's Back button: restore the previous entry and wait for its popstate. */
const back = (popstates = 1) => traverseHistory(-1, popstates);

describe('tab navigation (switch to Calendar and back)', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/demo-app');
  });
  afterEach(() => vi.restoreAllMocks());

  it('reads only our own history entries', () => {
    expect(tabFromHistoryState({ eolTab: 'calendar' })).toBe('calendar');
    expect(tabFromHistoryState({ idx: 1 })).toBeNull();
    expect(tabFromHistoryState(null)).toBeNull();
  });

  it('Back from Calendar returns to the tab you came from', async () => {
    const { result } = renderHook(() => useShell());
    act(() => result.current.setActiveTab('calendar'));
    expect(result.current.activeTab).toBe('calendar');
    expect(tabFromHistoryState(window.history.state)).toBe('calendar');

    await act(async () => { await back(); });
    expect(result.current.activeTab).toBe('today');
  });

  it('walks back through several tabs in order, and forward again', async () => {
    const { result } = renderHook(() => useShell());
    act(() => result.current.setActiveTab('calendar'));
    act(() => result.current.setActiveTab('map'));

    await act(async () => { await back(); });
    expect(result.current.activeTab).toBe('calendar');
    await act(async () => { await back(); });
    expect(result.current.activeTab).toBe('today');
    await act(async () => { await traverseHistory(1); });
    expect(result.current.activeTab).toBe('calendar');
  });

  it('going back does not push a new entry (no trap)', async () => {
    const { result } = renderHook(() => useShell());
    act(() => result.current.setActiveTab('calendar'));
    const push = vi.spyOn(window.history, 'pushState');
    await act(async () => { await back(); });
    expect(push).not.toHaveBeenCalled();
  });

  it('keeps the router state keys and bumps idx so react-router stays consistent', () => {
    window.history.replaceState({ usr: null, key: 'abc', idx: 0 }, '', '/demo-app');
    const { result } = renderHook(() => useShell());
    act(() => result.current.setActiveTab('calendar'));
    expect(window.history.state).toMatchObject({ key: 'abc', idx: 1, eolTab: 'calendar' });
  });

  it('does not touch history when disabled (embedded demo tours switch tabs on a timer)', () => {
    const push = vi.spyOn(window.history, 'pushState');
    const { result } = renderHook(() => useShell(false));
    act(() => result.current.setActiveTab('calendar'));
    expect(push).not.toHaveBeenCalled();
  });

  it('starts every tab at the top instead of inheriting the last tab\'s scroll offset', () => {
    const { result } = renderHook(() => useShell());
    const scrollTo = vi.fn();
    result.current.scroller.current.scrollTo = scrollTo as unknown as typeof Element.prototype.scrollTo;
    act(() => result.current.setActiveTab('calendar'));
    expect(scrollTo).toHaveBeenCalledWith({ top: 0 });
  });

  /** A finger landing at `x` (what the browser sees before it decides it is Back). */
  function touchAt(x: number) {
    const e = new Event('touchstart', { bubbles: true });
    Object.defineProperty(e, 'touches', { value: [{ clientX: x, clientY: 400 }] });
    document.body.dispatchEvent(e);
  }

  it('an edge swipe (drawer gesture) read as Back by the browser keeps the current tab', async () => {
    const onEdgeBack = vi.fn();
    const { result } = renderHook(() => useShell(true, onEdgeBack));
    act(() => result.current.setActiveTab('calendar'));

    touchAt(4);
    // Back pops to Today; the hook undoes it with forward(), a second popstate.
    await act(async () => { await back(2); });
    expect(result.current.activeTab).toBe('calendar');
    expect(onEdgeBack).toHaveBeenCalledTimes(1);
    expect(tabFromHistoryState(window.history.state)).toBe('calendar');

    // A real Back afterwards (no edge touch) still works.
    await act(async () => { await back(); });
    expect(result.current.activeTab).toBe('today');
    expect(onEdgeBack).toHaveBeenCalledTimes(1);
  });

  it('a touch away from the edge does not block Back', async () => {
    const { result } = renderHook(() => useShell());
    act(() => result.current.setActiveTab('calendar'));
    touchAt(200);
    await act(async () => { await back(); });
    expect(result.current.activeTab).toBe('today');
  });
});

describe('tab navigation on a touch phone', () => {
  const realMatchMedia = window.matchMedia;
  beforeEach(() => {
    window.history.replaceState(null, '', '/demo-app');
    window.matchMedia = ((query: string) => ({
      ...realMatchMedia(query),
      matches: query.includes('pointer: coarse'),
    })) as typeof window.matchMedia;
  });
  afterEach(() => {
    window.matchMedia = realMatchMedia;
    vi.restoreAllMocks();
  });

  it('switching tabs adds no history entry, so the edge-swipe Back preview has no home page to flash', () => {
    const push = vi.spyOn(window.history, 'pushState');
    const before = window.history.length;
    const { result } = renderHook(() => useShell());
    act(() => result.current.setActiveTab('calendar'));
    act(() => result.current.setActiveTab('map'));
    expect(push).not.toHaveBeenCalled();
    expect(window.history.length).toBe(before);
    expect(tabFromHistoryState(window.history.state)).toBe('map');
    expect(result.current.activeTab).toBe('map');
  });
});
