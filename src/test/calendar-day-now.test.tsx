import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WeekView } from '@/components/Calendar/WeekView';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en' }) }));
vi.mock('@/hooks/useWorkTypes', () => ({ useWorkTypes: () => ({ getWorkType: () => 'deep', setWorkType: vi.fn() }) }));
vi.mock('@/hooks/useIsDarkMode', () => ({ useIsDarkMode: () => true }));
vi.mock('@/components/StorageImage', () => ({ StorageImage: () => null }));

const HOUR = 72;
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 3, 8, 13, 0, 0));
  // jsdom has no layout: give the scroller a height so the target is computable.
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get() { return 600; } });
});
afterEach(() => {
  vi.useRealTimers();
  Reflect.deleteProperty(HTMLElement.prototype, 'clientHeight');
});

// Calendar › Day opens on its first entry: see calendar-day-plan-timeline.test.tsx.
describe('Week opens at the current time', () => {
  it('Week: same, for the real current hour (not an hour early)', () => {
    const { container } = render(
      <WeekView currentDate={new Date(2026, 3, 8)} dayRecords={new Map()} todos={[]} importedEvents={[]} onDayClick={vi.fn()} />,
    );
    act(() => { vi.advanceTimersByTime(800); });
    expect(parseFloat(screen.getByTestId('doodle-now-line').style.top)).toBe(13 * HOUR);
    const tops = [...container.querySelectorAll<HTMLElement>('div[style*="top"]')].map(e => parseFloat(e.style.top));
    expect(tops).toContain(Math.round(13 * HOUR - 600 * 0.35));
  });
});
