import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CalendarView } from '@/components/views/CalendarView';
import type { DayRecord } from '@/types';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: null, isDemo: true, authReady: true }) }));
vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en' }) }));
vi.mock('@/hooks/useWorkTypes', () => ({ useWorkTypes: () => ({ getWorkType: () => 'other' }) }));
vi.mock('@/hooks/useIsDarkMode', () => ({ useIsDarkMode: () => true }));
vi.mock('@/hooks/useImportedEvents', () => ({
  useImportedEvents: () => ({
    events: [], batches: [], loading: false,
    importICS: vi.fn(), addManualEvent: vi.fn(), updateEvent: vi.fn(),
    deleteBatch: vi.fn(), deleteSelected: vi.fn(), searchEvents: vi.fn(),
  }),
}));
vi.mock('@/components/DayDetail/DayDetailSheet', () => ({ DayDetailSheet: () => null }));
vi.mock('@/components/views/ICSImportManager', () => ({ ICSImportManager: () => null }));

const TITLE = 'Sat on the Low Library steps between lectures';
const record: DayRecord = {
  date: '2026-04-07',
  hasPhotos: false,
  hasSpecial: false,
  moments: [{ id: 'm1', date: '2026-04-07', text: TITLE, photos: [], createdAt: new Date(2026, 3, 7, 14, 40).toISOString() }],
};
// Stable references: CalendarView's effects depend on them.
const baseProps = {
  dayRecords: new Map([['2026-04-07', record]]),
  getMomentsForDate: () => [],
  todos: [],
  initialDate: new Date(2026, 3, 8),
};

const setWidth = (w: number) => Object.defineProperty(window, 'innerWidth', { value: w, configurable: true });
const openWeek = () => {
  render(<CalendarView {...baseProps} />);
  act(() => { fireEvent.click(screen.getByRole('tab', { name: 'Week' })); });
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'performance'] });
  vi.setSystemTime(new Date(2026, 3, 8, 12, 0, 0));
  localStorage.clear();
  localStorage.setItem('calendar-default-view', 'month');
});
afterEach(() => {
  vi.useRealTimers();
  setWidth(1024);
});

describe('Calendar Week on a phone', () => {
  it('writes the week as an agenda: seven day sections, the event as a full-title line', () => {
    setWidth(390);
    openWeek();
    const agenda = screen.getByTestId('week-agenda');
    const days = within(agenda).getAllByTestId('week-agenda-day');
    expect(days).toHaveLength(7);
    // Weeks start on Monday everywhere (lib/weekStart.ts), like the Day strip and Revisit.
    expect(days[0]).toHaveAttribute('data-date', '2026-04-06');
    expect(days[6]).toHaveAttribute('data-date', '2026-04-12');
    // The whole title is on the page, in the Tuesday section, not crushed into a column block.
    const line = within(days[1]).getByRole('button', { name: new RegExp(TITLE) });
    expect(line).toHaveTextContent('14:40');
    // No seven-column day header strip.
    expect(screen.queryByRole('button', { name: /^Mon\s*6$/ })).toBeNull();
  });

  it('tapping a day heading opens that day', () => {
    setWidth(390);
    openWeek();
    fireEvent.click(screen.getByRole('button', { name: 'Tuesday, April 7' }));
    expect(screen.getByRole('tab', { name: 'Day' })).toHaveAttribute('aria-selected', 'true');
  });
});

describe('Calendar Week on desktop', () => {
  it('keeps the seven-column time grid and no agenda', () => {
    setWidth(1280);
    openWeek();
    expect(screen.queryByTestId('week-agenda')).toBeNull();
    // Seven weekday header buttons (Sun..Sat) above the grid.
    for (const d of ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']) {
      expect(screen.getAllByText(d).length).toBeGreaterThan(0);
    }
    expect(screen.getAllByRole('button', { name: /^(Sun|Mon|Tue|Wed|Thu|Fri|Sat)\s*\d+$/ })).toHaveLength(7);
  });
});
