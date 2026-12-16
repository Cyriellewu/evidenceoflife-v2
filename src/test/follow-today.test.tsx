import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RETURN_TO_TODAY_AFTER_MS, useFollowToday } from '@/hooks/useFollowToday';

function setVisibility(state: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: state });
  document.dispatchEvent(new Event('visibilitychange'));
}

describe('useFollowToday', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 11, 16, 3, 13)); });
  afterEach(() => { vi.useRealTimers(); setVisibility('visible'); });

  it('keeps a day the person picked when they come back from the photo picker', () => {
    const onSync = vi.fn();
    renderHook(() => useFollowToday({ enabled: true, following: false, onSync }));
    // Tapping "+" opens the picker: the page hides, then focus returns a few seconds later.
    window.dispatchEvent(new Event('blur'));
    setVisibility('hidden');
    vi.advanceTimersByTime(8_000);
    setVisibility('visible');
    window.dispatchEvent(new Event('focus'));
    expect(onSync).not.toHaveBeenCalled();
  });

  it('goes back to today after a long time away', () => {
    const onSync = vi.fn();
    renderHook(() => useFollowToday({ enabled: true, following: false, onSync }));
    setVisibility('hidden');
    vi.advanceTimersByTime(RETURN_TO_TODAY_AFTER_MS + 1_000);
    setVisibility('visible');
    expect(onSync).toHaveBeenCalledTimes(1);
  });

  it('while following today it updates on return and every minute', () => {
    const onSync = vi.fn();
    renderHook(() => useFollowToday({ enabled: true, following: true, onSync }));
    expect(onSync).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60_000);
    expect(onSync).toHaveBeenCalledTimes(2);
    window.dispatchEvent(new Event('blur'));
    window.dispatchEvent(new Event('focus'));
    expect(onSync).toHaveBeenCalledTimes(3);
  });
});
