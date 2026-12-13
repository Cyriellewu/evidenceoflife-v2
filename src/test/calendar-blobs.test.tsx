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
  it('Month: a day with records is pencil-hatched in its activity colour; empty days keep the dashed ring', () => {
    render(<CalendarView {...props} />);
    const cell8 = screen.getByRole('button', { name: /^8/ });
    const hatch = within(cell8).getByTestId('doodle-hatch');
    expect(Number(hatch.getAttribute('data-level'))).toBe(dayBlobStyle([{ color: 'x' }, { color: 'x' }]).level);
    const pattern = within(cell8).getByTestId('hatch-pattern');
    expect(pattern.getAttribute('patternTransform')).toBe('rotate(45)');
    expect(pattern.querySelector('line')!.getAttribute('stroke')).toBe(hatch.querySelector('path')!.getAttribute('stroke'));
    expect(hatch.querySelector('path')!.getAttribute('fill')).toBe(`url(#${pattern.id})`);
    const cell9 = screen.getByRole('button', { name: /^9/ });
    const empty = within(cell9).getByTestId('doodle-hatch');
    expect(empty.getAttribute('data-level')).toBe('0');
    expect(within(cell9).queryByTestId('hatch-pattern')).toBeNull();
    expect(empty.querySelector('path')?.getAttribute('stroke-dasharray')).toBeTruthy();
  });
  it('Year: record days are hand-drawn blobs, and month titles are underlined', () => {
    render(<CalendarView {...props} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Year' }));
    expect(screen.getAllByTestId('doodle-blob')).toHaveLength(1);
    expect(screen.getAllByTestId('doodle-underline').length).toBeGreaterThanOrEqual(12);
  });
});

describe('month agenda rows', () => {
  it('has no chevrons and opens one small card for the tapped item only', () => {
    render(<CalendarView {...props} />);
    const rows = screen.getAllByTestId('month-day-agenda-item');
    expect(rows).toHaveLength(2);
    expect(rows[0].querySelector('.lucide-chevron-right')).toBeNull();
    fireEvent.click(within(rows[0]).getByRole('button'));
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
    const scroller = screen.getByTestId('month-day-agenda').parentElement as HTMLElement;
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
