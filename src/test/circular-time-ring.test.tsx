import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { CircularTimeRing } from '@/components/CircularTimeRing';
import { wobblyArc } from '@/lib/timeRing';

// jsdom has no PointerEvent; a MouseEvent subclass carries clientX/clientY.
if (!('PointerEvent' in window)) {
  (window as unknown as { PointerEvent: typeof MouseEvent }).PointerEvent = class PointerEvent extends MouseEvent {};
}

function setup() {
  const onWake = vi.fn();
  const onBed = vi.fn();
  const onCommit = vi.fn();
  const utils = render(
    <CircularTimeRing wakeHour={8} wakeMinute={0} bedtimeHour={23} bedtimeMinute={30} lang="en"
      onWakeChange={onWake} onBedtimeChange={onBed} onCommit={onCommit} />,
  );
  const svg = utils.container.querySelector('svg')!;
  svg.getBoundingClientRect = () => ({ left: 0, top: 0, width: 264, height: 264, right: 264, bottom: 264, x: 0, y: 0, toJSON: () => ({}) });
  return { onWake, onBed, onCommit, ...utils };
}

describe('CircularTimeRing doodle', () => {
  it('fires onCommit exactly once, on pointer-up, after several moves', () => {
    const { onWake, onCommit } = setup();
    fireEvent.pointerDown(screen.getByTestId('ring-hit-wake'));
    fireEvent.pointerMove(window, { clientX: 132, clientY: 20 });
    fireEvent.pointerMove(window, { clientX: 232, clientY: 132 });
    expect(onWake).toHaveBeenLastCalledWith(13, 0);
    expect(onCommit).not.toHaveBeenCalled();
    fireEvent.pointerUp(window);
    expect(onCommit).toHaveBeenCalledTimes(1);
    fireEvent.pointerMove(window, { clientX: 100, clientY: 20 });
    fireEvent.pointerUp(window);
    expect(onCommit).toHaveBeenCalledTimes(1);
  });

  it('has no emoji, hardcoded hsl colours or drop-shadow', () => {
    const { container } = setup();
    const html = container.innerHTML;
    expect(html).not.toMatch(/☀|🌙/u);
    expect(html).not.toMatch(/hsl\(\d/);
    expect(html).not.toMatch(/drop-shadow/);
  });

  it('draws the track as a path, not a circle, and it is not a drag target', () => {
    const { container, onWake, onBed } = setup();
    const track = screen.getByTestId('ring-track');
    expect(track.tagName.toLowerCase()).toBe('path');
    expect(track.getAttribute('stroke-dasharray')).toBeTruthy();
    fireEvent.pointerDown(track);
    fireEvent.pointerMove(window, { clientX: 100, clientY: 20 });
    expect(onWake).not.toHaveBeenCalled();
    expect(onBed).not.toHaveBeenCalled();
    // The only circles are the two invisible 44px hit targets.
    const circles = [...container.querySelectorAll('circle')];
    expect(circles).toHaveLength(2);
    circles.forEach(c => expect(c.getAttribute('r')).toBe('22'));
  });

  it('handles are sliders; arrow keys move 5 minutes and commit on key-up', () => {
    const { onWake, onBed, onCommit } = setup();
    const wake = screen.getByRole('slider', { name: 'Wake up' });
    expect(wake).toHaveAttribute('aria-valuetext', '8:00 AM');
    fireEvent.keyDown(wake, { key: 'ArrowRight' });
    expect(onWake).toHaveBeenCalledWith(8, 5);
    fireEvent.keyUp(wake, { key: 'ArrowRight' });
    expect(onCommit).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(screen.getByRole('slider', { name: 'Bedtime' }), { key: 'ArrowLeft' });
    expect(onBed).toHaveBeenCalledWith(23, 25);
  });

  it('wobblyArc is deterministic and shares points between overlapping arcs', () => {
    expect(wobblyArc(-90, 120, 3)).toBe(wobblyArc(-90, 120, 3));
    expect(wobblyArc(-90, 120, 3)).not.toBe(wobblyArc(-90, 120, 4));
    const full = wobblyArc(-90, 270, 3).split(' L ');
    const part = wobblyArc(-30, 100, 3).split(' L ').slice(1, -1);
    for (const pt of part) expect(full).toContain(pt);
  });
});
