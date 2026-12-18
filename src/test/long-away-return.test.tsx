import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RETURN_TO_TODAY_AFTER_MS } from '@/hooks/useFollowToday';
import { useLongAwayReturn } from '@/hooks/useLongAwayReturn';

function setVisibility(state: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: state });
  document.dispatchEvent(new Event('visibilitychange'));
}

describe('useLongAwayReturn (phone reopen starts fresh)', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 11, 17, 9, 13)); });
  afterEach(() => { vi.useRealTimers(); setVisibility('visible'); });

  it('keeps the page after a short trip away (photo picker, camera)', () => {
    const onReturn = vi.fn();
    renderHook(() => useLongAwayReturn({ enabled: true, onReturn }));
    setVisibility('hidden');
    vi.advanceTimersByTime(2 * 60_000);
    setVisibility('visible');
    expect(onReturn).not.toHaveBeenCalled();
  });

  it('fires once when the app is reopened after a long time away', () => {
    const onReturn = vi.fn();
    renderHook(() => useLongAwayReturn({ enabled: true, onReturn }));
    setVisibility('hidden');
    window.dispatchEvent(new Event('pagehide'));
    vi.advanceTimersByTime(RETURN_TO_TODAY_AFTER_MS + 1_000);
    setVisibility('visible');
    window.dispatchEvent(new Event('pageshow'));
    expect(onReturn).toHaveBeenCalledTimes(1);
  });

  it('does nothing when disabled (desktop)', () => {
    const onReturn = vi.fn();
    renderHook(() => useLongAwayReturn({ enabled: false, onReturn }));
    setVisibility('hidden');
    vi.advanceTimersByTime(RETURN_TO_TODAY_AFTER_MS + 1_000);
    setVisibility('visible');
    expect(onReturn).not.toHaveBeenCalled();
  });
});
