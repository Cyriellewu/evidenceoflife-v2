import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DayView } from '@/components/Calendar/DayView';
import { WeekView } from '@/components/Calendar/WeekView';

vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en' }) }));
vi.mock('@/hooks/useWorkTypes', () => ({ useWorkTypes: () => ({ getWorkType: () => 'other' }) }));
vi.mock('@/hooks/useIsDarkMode', () => ({ useIsDarkMode: () => true }));

// jsdom 20 has no PointerEvent: give fireEvent one that carries coordinates and pointerType.
beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
  class PointerEventPolyfill extends MouseEvent {
    pointerType: string;
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerType = init.pointerType ?? 'mouse';
    }
  }
  (window as unknown as { PointerEvent: unknown }).PointerEvent = PointerEventPolyfill;
});

const date = new Date(2026, 5, 10);
const touch = (y: number, x = 100) => ({ pointerType: 'touch', clientX: x, clientY: y, bubbles: true });

function renderDay() {
  const onAddEvent = vi.fn();
  const utils = render(
    <DayView date={date} dayRecords={new Map()} todos={[]} importedEvents={[]} onAddEvent={onAddEvent} />,
  );
  act(() => { vi.advanceTimersByTime(500); }); // past the "opened" carry-over window
  const grid = utils.container.querySelector('.select-none') as HTMLElement;
  return { onAddEvent, grid, scroller: grid.parentElement as HTMLElement };
}

describe('Calendar empty-slot create guard (touch)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 5, 10, 12, 0, 0));
  });
  afterEach(() => vi.useRealTimers());

  it('a tap shows a ghost and does not create; a second tap on the ghost creates', () => {
    const { onAddEvent, grid } = renderDay();
    fireEvent.pointerDown(grid, touch(360));
    fireEvent.pointerUp(grid, touch(360));
    expect(onAddEvent).not.toHaveBeenCalled();
    const chip = screen.getByRole('button', { name: '+ 05:00' });
    fireEvent.click(chip);
    expect(onAddEvent).toHaveBeenCalledTimes(1);
    expect(onAddEvent.mock.calls[0].slice(1, 5)).toEqual([5, 0, 5, 30]);
    expect(screen.queryByRole('button', { name: '+ 05:00' })).toBeNull();
  });

  it('the ghost disappears after about 3s', () => {
    const { onAddEvent, grid } = renderDay();
    fireEvent.pointerDown(grid, touch(360));
    fireEvent.pointerUp(grid, touch(360));
    act(() => { vi.advanceTimersByTime(3100); });
    expect(screen.queryByRole('button', { name: '+ 05:00' })).toBeNull();
    expect(onAddEvent).not.toHaveBeenCalled();
  });

  it('a pointer move over 8px never creates or shows a ghost, even held past 350ms', () => {
    const { onAddEvent, grid } = renderDay();
    fireEvent.pointerDown(grid, touch(360));
    fireEvent.pointerMove(grid, touch(380));
    act(() => { vi.advanceTimersByTime(500); });
    fireEvent.pointerUp(grid, touch(380));
    expect(onAddEvent).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: /^\+ / })).toBeNull();
  });

  it('a scroll of the container between down and up never creates', () => {
    const { onAddEvent, grid, scroller } = renderDay();
    fireEvent.pointerDown(grid, touch(360));
    scroller.scrollTop = 40;
    fireEvent.pointerUp(grid, touch(360));
    act(() => { vi.advanceTimersByTime(500); });
    expect(onAddEvent).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: /^\+ / })).toBeNull();
  });

  it('a pointercancel (browser took over for scrolling) never creates', () => {
    const { onAddEvent, grid } = renderDay();
    fireEvent.pointerDown(grid, touch(360));
    fireEvent.pointerCancel(grid, touch(360));
    act(() => { vi.advanceTimersByTime(500); });
    expect(onAddEvent).not.toHaveBeenCalled();
  });

  it('a long-press creates directly, with a haptic tick', () => {
    const vibrate = vi.fn();
    Object.defineProperty(navigator, 'vibrate', { configurable: true, value: vibrate });
    const { onAddEvent, grid } = renderDay();
    fireEvent.pointerDown(grid, touch(360));
    act(() => { vi.advanceTimersByTime(400); });
    expect(onAddEvent).toHaveBeenCalledTimes(1);
    expect(vibrate).toHaveBeenCalledWith(10);
    fireEvent.pointerUp(grid, touch(360));
    expect(onAddEvent).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: /^\+ / })).toBeNull();
  });

  it('Week view: tap shows a ghost, second tap creates on that day', () => {
    const onAddEvent = vi.fn();
    const { container } = render(
      <WeekView currentDate={date} dayRecords={new Map()} todos={[]} importedEvents={[]} onAddEvent={onAddEvent} />,
    );
    const column = container.querySelector('div.border-l') as HTMLElement;
    fireEvent.pointerDown(column, touch(360));
    fireEvent.pointerUp(column, touch(360));
    expect(onAddEvent).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '+ 05:00' }));
    expect(onAddEvent).toHaveBeenCalledTimes(1);
  });
});
