import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/components/StorageImage', () => ({
  StorageImage: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} />,
}));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: null, isDemo: true, authReady: true }) }));
const langState = vi.hoisted(() => ({ lang: 'en' as 'en' | 'zh' }));
vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: langState.lang }) }));
vi.mock('@/hooks/useWorkTypes', () => ({ useWorkTypes: () => ({ getWorkType: () => 'deep', setWorkType: vi.fn() }) }));
vi.mock('@/hooks/useIsDarkMode', () => ({ useIsDarkMode: () => false }));
vi.mock('@/hooks/useImportedEvents', () => ({
  useImportedEvents: () => ({
    events: [], batches: [], loading: false,
    importICS: vi.fn(), addManualEvent: vi.fn(), updateEvent: vi.fn(),
    deleteBatch: vi.fn(), deleteSelected: vi.fn(), searchEvents: vi.fn(),
  }),
}));
vi.mock('@/components/DayDetail/DayDetailSheet', () => ({ DayDetailSheet: () => null }));
vi.mock('@/components/views/ICSImportManager', () => ({ ICSImportManager: () => null }));
vi.mock('@/components/Calendar/DayView', () => ({ DayView: () => null }));
vi.mock('@/components/Calendar/WeekView', () => ({ WeekView: () => null }));

import { CalendarView } from '@/components/views/CalendarView';
import { MonthDayCell } from '@/components/Calendar/MonthDayCell';
import { getCalendarType } from '@/lib/calendarType';

const mo = (id: string, date: string, time: string, extra: Record<string, unknown> = {}) => ({
  id, date, text: `Note ${id}`, createdAt: `${date}T${time}:00`, tags: [], photos: [] as string[], ...extra,
});
const dayRecords = new Map([
  ['2026-04-08', { date: '2026-04-08', moments: [mo('a', '2026-04-08', '08:00', { photos: ['/p/a.jpg'] })], hasPhotos: true }],
  ['2026-04-10', { date: '2026-04-10', moments: [mo('b', '2026-04-10', '09:00')], hasPhotos: false }],
]) as never;
const props = { dayRecords, getMomentsForDate: () => [], todos: [], initialDate: new Date(2026, 3, 8) };
const cellOf = (date: string) => document.querySelector(`[data-testid="month-day-cell"][data-date="${date}"]`) as HTMLElement;
const setSearch = (q: string) => window.history.replaceState(null, '', `/${q}`);

afterEach(() => { setSearch(''); langState.lang = 'en'; });

describe('getCalendarType', () => {
  it('defaults to quiet and accepts compact / classic', () => {
    expect(getCalendarType('')).toBe('quiet');
    expect(getCalendarType('?calType=compact')).toBe('compact');
    expect(getCalendarType('?calType=CLASSIC')).toBe('classic');
    expect(getCalendarType('?calType=loud')).toBe('quiet');
  });
});

describe('Month, quiet (default): one small hierarchy', () => {
  it('the title is one small line (no display face, which zh bumps to 1.5rem), year muted', () => {
    render(<CalendarView {...props} />);
    const h1 = screen.getByRole('heading', { level: 1 });
    expect(h1).toHaveTextContent('April 2026');
    expect(h1.className).toContain('text-headline');
    expect(h1.className).not.toContain('font-display');
    expect(within(h1).getByText('2026').className).toContain('text-muted-foreground');
  });

  it('writes the Chinese title as "2026年 4月"', () => {
    langState.lang = 'zh';
    render(<CalendarView {...props} />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('2026年 4月');
  });

  it('month chevrons are hidden on phones, kept from md up', () => {
    render(<CalendarView {...props} />);
    for (const name of ['Next', 'Previous']) {
      expect(screen.getByRole('button', { name })).toHaveClass('hidden', 'md:inline-flex');
    }
  });

  it('the day section has no date heading or day arrows on a phone, only the small count', () => {
    render(<CalendarView {...props} />);
    const page = screen.getByTestId('month-day-page');
    expect(screen.queryByTestId('month-day-title')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Next day' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Previous day' })).toBeNull();
    expect(within(page).getByTestId('month-day-count').className).toContain('text-caption');
    // Tapping another day still changes the page.
    fireEvent.click(cellOf('2026-04-10'));
    expect(screen.getByTestId('month-day-page')).toHaveAttribute('data-date', '2026-04-10');
  });

  it('cells: small semibold number, a hairline, the picked day filled, the photo stack under the number', () => {
    render(<CalendarView {...props} />);
    const picked = cellOf('2026-04-08');
    expect(picked).toHaveAttribute('data-look', 'quiet');
    expect(picked.className).toContain('border-t');
    const num = within(picked).getByTestId('month-day-num');
    expect(num.className).toMatch(/text-footnote/);
    expect(num.className).toMatch(/font-semibold/);
    expect(num.className).toMatch(/rounded-full/);
    expect(num.className).toMatch(/bg-foreground/);
    const stack = within(picked).getByTestId('month-day-stack');
    expect(stack.contains(num)).toBe(false);
    expect(stack.className).toContain('h-[2.1rem]');
    expect(within(picked).queryByTestId('month-day-loop')).toBeNull();
    expect(within(cellOf('2026-04-10')).getByTestId('month-day-bar')).toBeInTheDocument();
    expect(screen.queryByTestId('month-rules')).toBeNull();
  });
});

describe('Month, compact and classic', () => {
  it('compact keeps the journal marks with small type and the small header', () => {
    setSearch('?calType=compact');
    render(<CalendarView {...props} />);
    expect(screen.getByRole('heading', { level: 1 }).className).toContain('text-headline');
    const picked = cellOf('2026-04-08');
    expect(picked).toHaveAttribute('data-look', 'compact');
    expect(within(picked).getByTestId('month-day-loop')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Next day' })).toBeNull();
  });

  it('classic is the old look: display title and the day heading with arrows', () => {
    setSearch('?calType=classic');
    render(<CalendarView {...props} />);
    expect(screen.getByRole('heading', { level: 1 }).className).toContain('font-display');
    expect(screen.getByTestId('month-day-title')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next day' })).toBeInTheDocument();
  });
});

describe('MonthDayCell quiet: today', () => {
  const base = { day: new Date('2026-04-08T12:00:00'), inMonth: true, photos: [], count: 0, onSelect: vi.fn(), onOpenDay: vi.fn(), look: 'quiet' as const };
  it('today picked is a filled accent circle; today not picked is accent ink', () => {
    const { rerender } = render(<MonthDayCell {...base} isToday isSelected />);
    expect(screen.getByTestId('month-day-num').className).toMatch(/bg-primary text-primary-foreground/);
    rerender(<MonthDayCell {...base} isToday isSelected={false} />);
    const cls = screen.getByTestId('month-day-num').className;
    expect(cls).toContain('text-primary');
    expect(cls).not.toContain('bg-primary');
  });
});
