import { describe, expect, it, vi } from 'vitest';
import { useRef } from 'react';
import { render } from '@testing-library/react';
import { readFileSync } from 'node:fs';

vi.mock('@/lib/haptics', () => ({ swipeHaptic: () => {} }));

import { enterFrom, followOffset, SWIPE_FROM_VAR, useSwipeGesture } from '@/hooks/useSwipeGesture';
import { SWIPE_MIN_PX } from '@/lib/calendarSwipe';

// Smoothness audit #5: the page follows the finger 1:1 (it used to stop at
// 27px), and the incoming page starts from where the finger left off instead
// of a fixed 40% on the far side.
function Probe({ onSwipe, width = 390 }: { onSwipe: () => void; width?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useSwipeGesture(ref, { axis: 'x', follow: true, onSwipe });
  return <div ref={(el) => { (ref as { current: HTMLDivElement | null }).current = el; if (el) Object.defineProperty(el, 'offsetWidth', { configurable: true, value: width }); }} data-testid="t" />;
}

function touch(type: string, el: Element, x: number, y: number) {
  const t = { clientX: x, clientY: y, identifier: 1, target: el } as unknown as Touch;
  const ev = new Event(type, { bubbles: true }) as Event & { touches: Touch[]; changedTouches: Touch[] };
  ev.touches = type === 'touchend' ? [] : [t];
  ev.changedTouches = [t];
  el.dispatchEvent(ev);
}

describe('swipe follow', () => {
  it('follows 1:1 up to half the width, then resists', () => {
    expect(followOffset(-120, 390)).toBe(-120);
    expect(followOffset(150, 390)).toBe(150);
    expect(followOffset(-295, 390)).toBeCloseTo(-(195 + 100 * 0.35));
    expect(Math.abs(followOffset(-1000, 390))).toBeLessThan(1000);
  });

  it('the incoming page starts where it would trail the finger, never past the old 40%', () => {
    expect(enterFrom(-27, 390)).toBeCloseTo(156);
    expect(enterFrom(-300, 390)).toBe(90);
    expect(enterFrom(390, 390)).toBe(0);
  });

  it('moves the element with the finger and hands the offset to the next page on release', () => {
    const onSwipe = vi.fn();
    const { getByTestId } = render(<Probe onSwipe={onSwipe} />);
    const el = getByTestId('t');
    touch('touchstart', el, 340, 400);
    touch('touchmove', el, 300, 401);
    touch('touchmove', el, 100, 402);
    expect(el.style.transform).toBe(`translate3d(${followOffset(-240, 390)}px,0,0)`);
    touch('touchmove', el, 60, 402);
    touch('touchend', el, 60, 402);
    expect(onSwipe).toHaveBeenCalledTimes(1);
    expect(el.style.transform).toBe('');
    expect(el.style.getPropertyValue(SWIPE_FROM_VAR)).toBe(`${Math.round(enterFrom(followOffset(-280, 390), 390))}px`);
  });

  it('a drag short of the threshold springs back from where it is', () => {
    const onSwipe = vi.fn();
    const { getByTestId } = render(<Probe onSwipe={onSwipe} />);
    const el = getByTestId('t');
    touch('touchstart', el, 300, 400);
    touch('touchmove', el, 290, 400);
    touch('touchmove', el, 300 - (SWIPE_MIN_PX - 10), 400);
    expect(el.style.transform).toBe(`translate3d(${-(SWIPE_MIN_PX - 10)}px,0,0)`);
    // Slow release: not a flick.
    const now = performance.now();
    vi.spyOn(performance, 'now').mockReturnValue(now + 5000);
    touch('touchend', el, 300 - (SWIPE_MIN_PX - 10), 400);
    vi.restoreAllMocks();
    expect(onSwipe).not.toHaveBeenCalled();
    expect(el.style.transform).toBe('');
    expect(el.style.transition).toContain('transform 280ms');
    expect(el.style.getPropertyValue(SWIPE_FROM_VAR)).toBe('');
  });

  it('the paging keyframes read --swipe-from, defaulting to the old distances', () => {
    const css = readFileSync('src/index.css', 'utf8');
    expect(css).toContain('translateX(var(--swipe-from, 40%))');
    expect(css).toContain('translateX(calc(-1 * var(--swipe-from, 40%)))');
    expect(css).toContain('translateX(var(--swipe-from, 28px))');
  });
});
