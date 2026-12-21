import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/components/StorageImage', () => ({
  StorageImage: ({ src, alt, onClick, className }: { src: string; alt: string; onClick?: () => void; className?: string }) => (
    <img src={src} alt={alt} onClick={onClick} className={className} />
  ),
}));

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
vi.mock('@/components/DayDetail/DayDetailSheet', () => ({ DayDetailSheet: () => null }));
vi.mock('@/components/views/ICSImportManager', () => ({ ICSImportManager: () => null }));
vi.mock('@/components/Calendar/DayView', () => ({ DayView: () => null }));
vi.mock('@/components/Calendar/WeekView', () => ({ WeekView: () => null }));

import { CalendarView } from '@/components/views/CalendarView';
import { MonthDayPage, type DayPageItem } from '@/components/Calendar/MonthDayPage';

const originalMatchMedia = window.matchMedia;
function setDesktop(on: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: on && query.includes('min-width: 1024px'),
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}
afterEach(() => { window.matchMedia = originalMatchMedia; });

const items: DayPageItem[] = [
  { id: 'a', label: 'Morning reset', color: 'hsl(var(--primary))', type: 'moment', timeLabel: '06:45' },
  { id: 'b', label: 'Call home', color: 'hsl(var(--accent))', type: 'todo', timeLabel: '08:10', durationMin: 15 },
  { id: 'c', label: 'Cathedral steps', color: 'hsl(var(--primary))', type: 'moment', timeLabel: '08:22', photos: ['/p/c.jpg'], place: 'Gardens', detail: 'Before class.' },
];

function renderPage(onOpenItem = vi.fn()) {
  render(<MonthDayPage date={new Date('2026-04-08T12:00:00')} lang="en" items={items} onPrev={vi.fn()} onNext={vi.fn()} onOpenItem={onOpenItem} onAddToDay={vi.fn()} />);
  return onOpenItem;
}


// These specs pin the journal month wall (`?calType=classic`); the default quiet
// look is covered in calendar-type-scale.test.tsx.
beforeEach(() => window.history.replaceState(null, '', '/?calType=classic'));
afterEach(() => window.history.replaceState(null, '', '/'));

describe('Calendar desktop day pane is an agenda written on the page', () => {
  it('lists one unboxed line per entry: muted tabular time, activity-colour dot, title', () => {
    setDesktop(true);
    renderPage();
    const lines = screen.getAllByTestId('month-day-line');
    expect(lines).toHaveLength(3);
    const first = within(lines[0]);
    expect(first.getByText('06:45').className).toMatch(/tabular-nums/);
    expect(first.getByText('06:45').className).toMatch(/text-muted-foreground/);
    expect(first.getByTestId('month-day-line-dot')).toHaveStyle({ backgroundColor: 'hsl(var(--primary))' });
    expect(first.getByText('Morning reset')).toBeInTheDocument();
    expect(within(lines[1]).getByText('15m')).toBeInTheDocument();
    for (const el of [screen.getByTestId('month-day-agenda'), ...lines]) {
      expect(el.className).not.toMatch(/(^|\s)(border|border-\S+|shadow|shadow-\S+|bg-card|rounded-\S+)(\s|$)/);
    }
    expect(screen.queryByTestId('recap-entry')).toBeNull();
    expect(screen.queryByTestId('recap-mini-run')).toBeNull();
  });

  it('keeps every line a 44px tap target that opens the entry, and the photo opens its lightbox', () => {
    setDesktop(true);
    const onOpen = renderPage();
    const button = within(screen.getAllByTestId('month-day-line')[1]).getByRole('button');
    expect(button.className).toContain('min-h-11');
    fireEvent.click(button);
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ id: 'b' }));
    expect(screen.getByTestId('recap-collage')).toBeInTheDocument();
    fireEvent.click(screen.getByAltText(/Cathedral steps/));
    expect(screen.getByTestId('photo-lightbox')).toBeInTheDocument();
  });

  it('phones keep the Recap layout (no agenda)', () => {
    setDesktop(false);
    renderPage();
    expect(screen.queryByTestId('month-day-agenda')).toBeNull();
    expect(screen.getByTestId('month-day-recap')).toBeInTheDocument();
  });
});

describe('Calendar month wall gridlines', () => {
  it('are faint pencil rules (10% ink or lighter), from a token, not a hex', () => {
    render(<CalendarView dayRecords={new Map() as never} getMomentsForDate={() => []} todos={[]} initialDate={new Date(2026, 3, 8)} />);
    const svg = screen.getByTestId('month-rules').querySelector('svg')!;
    const cls = svg.getAttribute('class') ?? '';
    const m = cls.match(/text-foreground\/(\[?[\d.]+\]?)/);
    expect(m, cls).not.toBeNull();
    const raw = m![1].replace(/[[\]]/g, '');
    const alpha = raw.includes('.') ? Number(raw) : Number(raw) / 100;
    expect(alpha).toBeLessThanOrEqual(0.1);
    expect(cls).not.toMatch(/#[0-9a-f]{3,6}/i);
  });
});
