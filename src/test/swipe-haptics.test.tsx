import { describe, expect, it, vi, beforeEach } from 'vitest';
import { useRef } from 'react';
import { render } from '@testing-library/react';

const swipeHaptic = vi.fn();
vi.mock('@/lib/haptics', () => ({ swipeHaptic: () => swipeHaptic() }));

import { useSwipeGesture } from '@/hooks/useSwipeGesture';

function Probe({ onSwipe }: { onSwipe: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useSwipeGesture(ref, { axis: 'x', onSwipe });
  return <div ref={ref} data-testid="t" />;
}

function touch(type: string, el: Element, x: number, y: number) {
  const t = { clientX: x, clientY: y, identifier: 1, target: el } as unknown as Touch;
  const ev = new Event(type, { bubbles: true }) as Event & { touches: Touch[]; changedTouches: Touch[] };
  ev.touches = type === 'touchend' ? [] : [t];
  ev.changedTouches = [t];
  el.dispatchEvent(ev);
}

describe('useSwipeGesture haptics', () => {
  beforeEach(() => swipeHaptic.mockClear());

  it('ticks once on a committed swipe, not on touchmove', () => {
    const onSwipe = vi.fn();
    const { getByTestId } = render(<Probe onSwipe={onSwipe} />);
    const el = getByTestId('t');
    touch('touchstart', el, 300, 200);
    touch('touchmove', el, 200, 202);
    touch('touchmove', el, 100, 203);
    expect(swipeHaptic).not.toHaveBeenCalled();
    touch('touchend', el, 100, 203);
    expect(onSwipe).toHaveBeenCalledTimes(1);
    expect(swipeHaptic).toHaveBeenCalledTimes(1);
  });

  it('does not tick on a short swipe or a cancelled one', () => {
    const onSwipe = vi.fn();
    const { getByTestId } = render(<Probe onSwipe={onSwipe} />);
    const el = getByTestId('t');
    touch('touchstart', el, 300, 200);
    touch('touchend', el, 295, 200);
    touch('touchstart', el, 300, 200);
    touch('touchmove', el, 150, 200);
    touch('touchcancel', el, 150, 200);
    touch('touchend', el, 150, 200);
    expect(onSwipe).not.toHaveBeenCalled();
    expect(swipeHaptic).not.toHaveBeenCalled();
  });
});
