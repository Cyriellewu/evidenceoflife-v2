import { act, renderHook } from '@testing-library/react';
import { useRef, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tabFromHistoryState, useTabNavigation } from '@/hooks/useTabNavigation';
import type { TabType } from '@/types';

/** Index's tab state, as a hook: switch tabs, and let the hook own history + scroll. */
function useShell(enabled = true) {
  const [activeTab, setActiveTab] = useState<TabType>('today');
  const scroller = useRef<HTMLElement>(document.createElement('main'));
  useTabNavigation({ activeTab, setActiveTab, scrollRef: scroller, enabled });
  return { activeTab, setActiveTab, scroller };
}

/** Emulates the browser's Back button: restore the previous entry and fire popstate. */
function back() {
  window.history.back();
  return new Promise<void>((resolve) => setTimeout(resolve, 20));
}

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
    await act(async () => { window.history.forward(); await new Promise((r) => setTimeout(r, 20)); });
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
});
