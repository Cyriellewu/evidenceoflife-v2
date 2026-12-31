import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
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

// Calendar › Day uses the Plan timeline's own gesture (press-and-hold, then name it):
// see calendar-day-plan-timeline.test.tsx.
describe('Calendar Week empty-slot create guard (touch)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 5, 10, 12, 0, 0));
  });
  afterEach(() => vi.useRealTimers());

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
