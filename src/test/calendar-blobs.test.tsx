import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CalendarView } from '@/components/views/CalendarView';
import { blobLevel } from '@/components/DoodleCircle';
import { dayBlobStyle } from '@/components/Calendar/dayBlob';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: null, isDemo: true, authReady: true }) }));
vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en' }) }));
vi.mock('@/hooks/useWorkTypes', () => ({ useWorkTypes: () => ({ getWorkType: () => 'deep', setWorkType: vi.fn() }) }));
vi.mock('@/hooks/useIsDarkMode', () => ({ useIsDarkMode: () => true }));
vi.mock('@/hooks/useImportedEvents', () => ({
  useImportedEvents: () => ({
    events: [], batches: [], loading: false,
    importICS: vi.fn(), addManualEvent: vi.fn(), updateEvent: vi.fn(),
    deleteBatch: vi.fn(), deleteSelected: vi.fn(), searchEvents: vi.fn(),
  }),
}));
vi.mock('@/components/StorageImage', () => ({ StorageImage: () => null }));
vi.mock('@/components/DayDetail/DayDetailSheet', () => ({ DayDetailSheet: () => null }));
vi.mock('@/components/views/ICSImportManager', () => ({ ICSImportManager: () => null }));
vi.mock('@/components/Calendar/DayView', () => ({ DayView: () => null }));
vi.mock('@/components/Calendar/WeekView', () => ({ WeekView: () => null }));
vi.mock('@/hooks/useReminders', () => ({ useReminders: () => ({ reminders: [], addReminderAt: vi.fn(), deleteReminder: vi.fn(), toggleReminder: vi.fn() }) }));

const mk = (id: string, text: string) => ({ id, text, createdAt: '2026-04-08T09:00:00', tags: [], photos: [] });
const dayRecords = new Map([
  ['2026-04-08', { date: '2026-04-08', moments: [mk('a', 'First note'), mk('b', 'Second note')] }],
]) as never;
const props = { dayRecords, getMomentsForDate: () => [], todos: [], initialDate: new Date(2026, 3, 8) };

describe('day blobs', () => {
  it('scales intensity with how much was logged', () => {
    expect([0, 1, 2, 3, 4, 5, 9].map(blobLevel)).toEqual([0, 1, 2, 3, 3, 4, 4]);
  });
  it('takes the most common colour, or the accent when empty', () => {
    expect(dayBlobStyle([{ color: 'red' }, { color: 'blue' }, { color: 'blue' }])).toEqual({ level: 3, color: 'blue' });
    expect(dayBlobStyle([]).color).toBe('hsl(var(--primary))');
  });
  it('Month: a day with records and no photo gets a colour patch in its activity colour; an empty day is only its number', () => {
    render(<CalendarView {...props} />);
    const cell8 = screen.getByRole('button', { name: /^8/ });
    expect(cell8).toHaveAttribute('data-kind', 'patch');
    const blob = within(cell8).getByTestId('doodle-blob');
    expect(Number(blob.getAttribute('data-level'))).toBeGreaterThanOrEqual(2);
    expect(blob.querySelector('path')!.getAttribute('fill')).toBe(blob.querySelector('path')!.getAttribute('stroke'));
    const cell9 = screen.getByRole('button', { name: /^9/ });
    expect(cell9).toHaveAttribute('data-kind', 'empty');
    expect(within(cell9).queryByTestId('doodle-blob')).toBeNull();
    expect(within(cell9).queryByTestId('doodle-hatch')).toBeNull();
  });
  it('Year: record days are hand-drawn blobs, and month titles are underlined', () => {
    render(<CalendarView {...props} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Year' }));
    expect(screen.getAllByTestId('doodle-blob')).toHaveLength(1);
    expect(screen.getAllByTestId('doodle-underline').length).toBeGreaterThanOrEqual(12);
  });
});

describe('month day page rows', () => {
  it('small entries fold into one line; lifting one into a card and tapping it opens the small card for that item only', () => {
    render(<CalendarView {...props} />);
    expect(screen.queryByTestId('month-day-agenda')).toBeNull();
    const chips = screen.getAllByTestId('recap-compact-chip');
    expect(chips).toHaveLength(2);
    fireEvent.click(chips[0]);
    const entry = screen.getByTestId('recap-entry');
    fireEvent.click(within(entry).getByRole('button', { name: /First note/ }));
    const card = screen.getByRole('button', { name: 'Close' }).closest('div.space-y-3') as HTMLElement;
    expect(card).toHaveTextContent('First note');
    expect(card).not.toHaveTextContent('Second note');
  });
});

describe('switcher hide on scroll', () => {
  it('hides when the page scrolls down, shows on scroll up and on view change', () => {
    const slot = document.createElement('div');
    slot.id = 'mobile-nav-center';
    document.body.appendChild(slot);
    Object.defineProperty(HTMLElement.prototype, 'offsetParent', { configurable: true, get() { return this.parentNode; } });
    render(<CalendarView {...props} />);
    const wrap = () => screen.getByTestId('calendar-switcher-wrap');
    const scroller = screen.getByTestId('month-day-scroller');
    const scrollTo = (y: number) => { fireEvent.wheel(scroller); scroller.scrollTop = y; fireEvent.scroll(scroller); };
    expect(wrap().dataset.hidden).toBe('false');
    scrollTo(5); scrollTo(30);
    expect(wrap().dataset.hidden).toBe('true');
    scrollTo(26);
    expect(wrap().dataset.hidden).toBe('false');
    scrollTo(60);
    expect(wrap().dataset.hidden).toBe('true');
    fireEvent.click(within(slot).getByRole('tab', { name: 'Week' }));
    expect(wrap().dataset.hidden).toBe('false');
    // A scroll nobody caused (auto-scroll to "now") never hides it.
    scroller.scrollTop = 0;
    fireEvent.scroll(scroller);
    vi.spyOn(performance, 'now').mockReturnValue(performance.now() + 60_000);
    scroller.scrollTop = 90;
    fireEvent.scroll(scroller);
    expect(wrap().dataset.hidden).toBe('false');
    vi.restoreAllMocks();
    slot.remove();
    Reflect.deleteProperty(HTMLElement.prototype, 'offsetParent');
  });
});
