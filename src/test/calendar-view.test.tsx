import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CalendarView } from '@/components/views/CalendarView';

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
vi.mock('@/components/Calendar/DayView', () => ({ DayView: () => <div data-testid="day-view" /> }));
vi.mock('@/components/Calendar/WeekView', () => ({ WeekView: () => <div data-testid="week-view" /> }));

/** Dispatches a one-finger drag as real touch events (jsdom has no Touch constructor). */
function swipe(el: Element, from: [number, number], to: [number, number]) {
  const fire = (type: string, [x, y]: [number, number]) => {
    const ev = new Event(type, { bubbles: true, cancelable: true });
    const touch = { clientX: x, clientY: y, identifier: 1, target: el };
    Object.defineProperty(ev, 'touches', { value: type === 'touchend' ? [] : [touch] });
    Object.defineProperty(ev, 'changedTouches', { value: [touch] });
    act(() => { el.dispatchEvent(ev); });
  };
  fire('touchstart', from);
  fire('touchmove', [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2]);
  fire('touchmove', to);
  fire('touchend', to);
}

// Stable references: CalendarView's effects depend on them.
const baseProps = {
  dayRecords: new Map(),
  getMomentsForDate: () => [],
  todos: [],
  initialDate: new Date(2026, 3, 8),
};
const selectedTab = () => screen.getByRole('tab', { selected: true }).textContent;
const heading = () => screen.getByRole('heading', { level: 1 }).textContent;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'performance'] });
  vi.setSystemTime(new Date(2026, 3, 8, 12, 0, 0));
  localStorage.clear();
  localStorage.setItem('calendar-default-view', 'month');
});
afterEach(() => {
  vi.useRealTimers();
  document.getElementById('mobile-nav-center')?.remove();
  Reflect.deleteProperty(HTMLElement.prototype, 'offsetParent');
});

describe('CalendarView: one place to switch views', () => {
  it('has no "Day" jump under the day heading; the switcher is the only Day control', () => {
    render(<CalendarView {...baseProps} />);
    expect(screen.getByText('Wednesday, Apr 8')).toBeInTheDocument();
    // The only control named Day is the switcher tab; there is no extra link/button.
    expect(screen.queryAllByRole('button', { name: /^Day$/ })).toHaveLength(0);
    expect(screen.getAllByText('Day')).toHaveLength(1);
    expect(screen.getByRole('tab', { name: 'Day' })).toBeInTheDocument();
    expect(selectedTab()).toBe('Month');
  });

  it('the switcher changes the view and moves the thumb', () => {
    render(<CalendarView {...baseProps} />);
    const thumb = screen.getByTestId('view-switcher-thumb');
    expect(thumb.style.transform).toBe('translateX(200%)');

    fireEvent.click(screen.getByRole('tab', { name: 'Week' }));
    expect(selectedTab()).toBe('Week');
    expect(screen.getByTestId('week-view')).toBeInTheDocument();
    expect(thumb.style.transform).toBe('translateX(100%)');

    fireEvent.click(screen.getByRole('tab', { name: 'Day' }));
    expect(selectedTab()).toBe('Day');
    expect(screen.getByTestId('day-view')).toBeInTheDocument();
    expect(thumb.style.transform).toBe('translateX(0%)');
  });

  it('the thumb uses the glass-thin surface and a transform transition that reduced motion turns off', () => {
    render(<CalendarView {...baseProps} />);
    const thumb = screen.getByTestId('view-switcher-thumb');
    expect(thumb).toHaveClass('glass-thin', 'transition-transform', 'motion-reduce:transition-none');
  });

  it('swiping sideways on the calendar body steps through the views', () => {
    render(<CalendarView {...baseProps} />);
    const body = screen.getByTestId('calendar-body');
    swipe(body, [300, 400], [80, 405]);
    expect(selectedTab()).toBe('Year');
    swipe(body, [80, 400], [320, 402]);
    expect(selectedTab()).toBe('Month');
    swipe(body, [80, 400], [320, 402]);
    expect(selectedTab()).toBe('Week');
    swipe(body, [80, 400], [320, 402]);
    expect(selectedTab()).toBe('Day');
    swipe(body, [80, 400], [320, 402]); // clamps at Day
    expect(selectedTab()).toBe('Day');
  });

  it('swiping the switcher itself steps views, and ignores touches that start at the drawer edge', () => {
    render(<CalendarView {...baseProps} />);
    const tablist = screen.getByTestId('calendar-view-switcher');
    swipe(tablist, [200, 20], [40, 20]);
    expect(selectedTab()).toBe('Year');
    swipe(tablist, [10, 20], [200, 20]);
    expect(selectedTab()).toBe('Year');
  });

  it('a vertical scroll over the body does not change the view', () => {
    render(<CalendarView {...baseProps} />);
    swipe(screen.getByTestId('month-grid'), [200, 100], [205, 400]);
    expect(selectedTab()).toBe('Month');
  });
});

describe('CalendarView: month by swipe', () => {
  it('swipe up on the month grid goes to the next month, down to the previous', () => {
    render(<CalendarView {...baseProps} />);
    expect(heading()).toBe('April 2026');
    const grid = screen.getByTestId('month-grid');
    swipe(grid, [200, 320], [202, 160]);
    expect(heading()).toBe('May 2026');
    swipe(grid, [200, 160], [198, 320]);
    swipe(grid, [200, 160], [198, 320]);
    expect(heading()).toBe('March 2026');
  });

  it('keeps the quiet chevrons for keyboards and screen readers', () => {
    render(<CalendarView {...baseProps} />);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(heading()).toBe('May 2026');
    fireEvent.click(screen.getByRole('button', { name: 'Previous' }));
    fireEvent.click(screen.getByRole('button', { name: 'Previous' }));
    expect(heading()).toBe('March 2026');
  });

  it('the slide direction follows the swipe (reduced motion drops the animation in CSS)', () => {
    render(<CalendarView {...baseProps} />);
    const grid = screen.getByTestId('month-grid');
    swipe(grid, [200, 320], [202, 160]);
    expect(grid.querySelector('[data-cal-slide="month-next"]')).not.toBeNull();
    swipe(grid, [200, 160], [198, 320]);
    expect(grid.querySelector('[data-cal-slide="month-prev"]')).not.toBeNull();
  });
});

describe('CalendarView: doodles', () => {
  it('circles today, and only today', () => {
    render(<CalendarView {...baseProps} />);
    const circles = screen.getAllByTestId('doodle-circle');
    expect(circles).toHaveLength(1);
    expect(circles[0].parentElement).toHaveTextContent('8');
  });

  it('does not circle anything in a month that does not contain today', () => {
    render(<CalendarView {...baseProps} />);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.queryByTestId('doodle-circle')).toBeNull();
  });

  it('gives the picked day a scribble underline instead of a ring', () => {
    render(<CalendarView {...baseProps} />);
    fireEvent.click(screen.getByRole('button', { name: /^14/ }));
    const underline = screen.getByTestId('doodle-underline');
    expect(underline.parentElement).toHaveTextContent('14');
  });
});

describe('CalendarView: phone header', () => {
  function mountPhoneSlot() {
    // jsdom has no layout: report every element as rendered so the phone slot is used.
    Object.defineProperty(HTMLElement.prototype, 'offsetParent', { configurable: true, get() { return this.parentNode; } });
    const slot = document.createElement('div');
    slot.id = 'mobile-nav-center';
    document.body.appendChild(slot);
    return slot;
  }

  it('puts the switcher in the top bar centre and folds Search and Import into one overflow menu', () => {
    const slot = mountPhoneSlot();
    render(<CalendarView {...baseProps} />);
    expect(within(slot).getByRole('tablist', { name: 'Calendar view' })).toBeInTheDocument();
    // Star stays next to the switcher.
    expect(within(slot).getByRole('button', { name: /default view/i })).toBeInTheDocument();
    // Nothing else competes for width.
    expect(screen.queryByRole('button', { name: 'Search' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Import calendar' })).toBeNull();
    expect(screen.getByRole('button', { name: 'More' })).toBeInTheDocument();
  });

  it('on desktop Search and Import stay one click away', () => {
    render(<CalendarView {...baseProps} />);
    expect(screen.getByRole('button', { name: 'Search' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Import calendar' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'More' })).toBeNull();
  });
});
