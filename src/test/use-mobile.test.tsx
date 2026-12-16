import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { useIsMobile } from '@/hooks/use-mobile';

// A phone must get its layout on the first render: starting "desktop" for a frame
// made the Calendar Week draw its seven-column grid before swapping to the agenda.
const original = window.innerWidth;
afterEach(() => { Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: original }); });

function setWidth(w: number) { Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: w }); }

describe('useIsMobile', () => {
  it('is true on the very first render at phone width', () => {
    setWidth(390);
    const seen: boolean[] = [];
    renderHook(() => { const v = useIsMobile(); seen.push(v); return v; });
    expect(seen[0]).toBe(true);
    expect(seen.every(Boolean)).toBe(true);
  });

  it('is false on the first render at desktop width', () => {
    setWidth(1280);
    const { result } = renderHook(() => useIsMobile());
    expect(result.current).toBe(false);
  });
});
