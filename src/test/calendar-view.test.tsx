import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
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

// CPU-heavy, not timing-dependent: these tests are synchronous (no timers, no
// async waits; swipes clear the distance threshold, so their speed is never
// read). The cost is Testing Library's role queries on the full CalendarView:
// each getByRole runs jsdom getComputedStyle per element (~1-1.6 ms idle,
// measured), ~0.5 s per test idle and 5-9 s on a contended CI box. Give the
// file headroom instead of letting the 5 s default fail a correct test.
vi.setConfig({ testTimeout: 20_000 });

// These specs pin the journal month wall (`?calType=classic`); the default quiet
// look is covered in calendar-type-scale.test.tsx.
beforeEach(() => {
  window.history.replaceState(null, '', '/?calType=classic');
  vi.useFakeTimers({ toFake: ['Date', 'performance'] });
  vi.setSystemTime(new Date(2026, 3, 8, 12, 0, 0));
  localStorage.clear();
  localStorage.setItem('calendar-default-view', 'month');
});
afterEach(() => {
  window.history.replaceState(null, '', '/');
  vi.useRealTimers();
  document.getElementById('mobile-nav-center')?.remove();
  Reflect.deleteProperty(HTMLElement.prototype, 'offsetParent');
});

describe('CalendarView: one place to switch views', () => {
  it('has no "Day" jump under the day heading; the switcher is the only Day control', () => {
    render(<CalendarView {...baseProps} />);
    expect(screen.getByText('Wed, Apr 8')).toBeInTheDocument();
    // The only control named Day is the switcher tab; there is no extra link/button.
    expect(screen.queryAllByRole('button', { name: /^Day$/ })).toHaveLength(0);
    expect(screen.getAllByText('Day')).toHaveLength(1);
    expect(screen.getByRole('tab', { name: 'Day' })).toBeInTheDocument();
    expect(selectedTab()).toBe('Month');
  });

  it('the switcher changes the view', () => {
    render(<CalendarView {...baseProps} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Week' }));
    expect(selectedTab()).toBe('Week');
    expect(screen.getByTestId('week-view')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Day' }));
    expect(selectedTab()).toBe('Day');
    expect(screen.getByTestId('day-view')).toBeInTheDocument();
  });

  it('the switcher is the shared SlidingSegmented ink tabs, with the default-view pin beside it', () => {
    render(<CalendarView {...baseProps} />);
    const wrap = screen.getByTestId('calendar-view-switcher');
    const seg = within(wrap).getByTestId('sliding-segmented');
    expect(seg).toHaveAttribute('data-variant', 'ink');
    expect(within(seg).getAllByRole('tab')).toHaveLength(4);
    expect(within(seg).getByTestId('sliding-thumb')).toBeInTheDocument();
    expect(within(wrap).getByTestId('default-view-pin')).toBeInTheDocument();
  });

  it('swiping sideways on Month and Year pages through time and never changes the view', () => {
    render(<CalendarView {...baseProps} />);
    const body = screen.getByTestId('calendar-body');
    expect(heading()).toBe('April 2026');
    swipe(body, [300, 400], [80, 405]);
    expect(heading()).toBe('May 2026');
    swipe(body, [80, 400], [320, 402]);
    swipe(body, [80, 400], [320, 402]);
    expect(heading()).toBe('March 2026');
    expect(selectedTab()).toBe('Month');
    fireEvent.click(screen.getByRole('tab', { name: 'Year' }));
    expect(heading()).toBe('2026');
    swipe(body, [300, 400], [80, 405]);
    expect(heading()).toBe('2027');
    swipe(body, [80, 400], [320, 402]);
    swipe(body, [80, 400], [320, 402]);
    expect(heading()).toBe('2025');
    expect(selectedTab()).toBe('Year');
  });

  it('Month: a small move or a vertical-dominant drag on the body does nothing sideways', () => {
    render(<CalendarView {...baseProps} />);
    const body = screen.getByTestId('calendar-body');
    swipe(body, [200, 400], [190, 402]);
    swipe(body, [200, 300], [260, 420]);
    expect(heading()).toBe('April 2026');
  });

  it('Month sideways swipe slides horizontally; the swipe surfaces only claim pan-y / their own gestures', () => {
    render(<CalendarView {...baseProps} />);
    const body = screen.getByTestId('calendar-body');
    expect(body).toHaveClass('touch-pan-y');
    swipe(body, [300, 400], [80, 405]);
    expect(screen.getByTestId('month-grid').querySelector('[data-cal-slide="month-left"]')).not.toBeNull();
    swipe(body, [80, 400], [320, 402]);
    expect(screen.getByTestId('month-grid').querySelector('[data-cal-slide="month-right"]')).not.toBeNull();
  });

  it('a vertical scroll over the body does not change the view', () => {
    render(<CalendarView {...baseProps} />);
    swipe(screen.getByTestId('month-grid'), [200, 100], [205, 400]);
    expect(selectedTab()).toBe('Month');
  });
});

describe('CalendarView: month by swipe', () => {
  it('a vertical drag on the month grid never changes the month (only sideways swipes and the arrows do)', () => {
    render(<CalendarView {...baseProps} />);
    expect(heading()).toBe('April 2026');
    const grid = screen.getByTestId('month-grid');
    swipe(grid, [200, 320], [202, 160]);
    expect(heading()).toBe('April 2026');
    swipe(grid, [200, 160], [198, 320]);
    expect(heading()).toBe('April 2026');
    swipe(grid, [300, 300], [80, 305]);
    expect(heading()).toBe('May 2026');
  });

  it('hides the Week chevrons on phones and keeps them from md up', () => {
    render(<CalendarView {...baseProps} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Week' }));
    for (const name of ['Next', 'Previous']) {
      expect(screen.getByRole('button', { name })).toHaveClass('hidden', 'md:inline-flex');
    }
    fireEvent.click(screen.getByRole('tab', { name: 'Month' }));
    expect(screen.getByRole('button', { name: 'Next' })).not.toHaveClass('hidden');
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
    swipe(grid, [300, 300], [80, 305]);
    expect(grid.querySelector('[data-cal-slide="month-left"]')).not.toBeNull();
    swipe(grid, [80, 300], [300, 305]);
    expect(grid.querySelector('[data-cal-slide="month-right"]')).not.toBeNull();
  });
});

describe('CalendarView: Day and Week swipe through time, not views', () => {
  const open = (name: string) => fireEvent.click(screen.getByRole('tab', { name }));
  it('Day: left swipe is the next day, right the previous, the mode stays Day, and there are no arrows', () => {
    render(<CalendarView {...baseProps} />);
    open('Day');
    expect(heading()).toBe('April 8, 2026');
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Previous' })).toBeNull();
    const body = screen.getByTestId('calendar-body');
    swipe(body, [300, 300], [120, 304]);
    expect(heading()).toBe('April 9, 2026');
    swipe(body, [120, 300], [300, 304]);
    swipe(body, [120, 300], [300, 304]);
    expect(heading()).toBe('April 7, 2026');
    expect(selectedTab()).toBe('Day');
  });
  it('Week: a sideways swipe changes the week and never the view', () => {
    render(<CalendarView {...baseProps} />);
    open('Week');
    const before = heading();
    const body = screen.getByTestId('calendar-body');
    swipe(body, [300, 300], [120, 304]);
    expect(heading()).not.toBe(before);
    expect(selectedTab()).toBe('Week');
    swipe(body, [120, 300], [300, 304]);
    expect(heading()).toBe(before);
    expect(selectedTab()).toBe('Week');
  });
  it('Day: paging sets a direction-aware data-slide on the page, even with no events', () => {
    render(<CalendarView {...baseProps} />);
    open('Day');
    const body = screen.getByTestId('calendar-body');
    expect(screen.getByTestId('calendar-page')).not.toHaveAttribute('data-slide');
    swipe(body, [300, 300], [120, 304]);
    expect(screen.getByTestId('calendar-page')).toHaveAttribute('data-slide', 'left');
    swipe(body, [120, 300], [300, 304]);
    expect(screen.getByTestId('calendar-page')).toHaveAttribute('data-slide', 'right');
  });
  it('Week: paging sets data-slide, and switching view clears it', () => {
    render(<CalendarView {...baseProps} />);
    open('Week');
    swipe(screen.getByTestId('calendar-body'), [300, 300], [120, 304]);
    expect(screen.getByTestId('calendar-page')).toHaveAttribute('data-slide', 'left');
    open('Day');
    expect(screen.getByTestId('calendar-page')).not.toHaveAttribute('data-slide');
  });
  it('CSS: slide only under no-preference; reduced motion falls back to a fade', () => {
    const css = readFileSync(resolve(__dirname, '../index.css'), 'utf8');
    const reduce = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce) {\n  [data-slide'));
    expect(reduce.slice(0, reduce.indexOf('\n}\n'))).toContain('cal-page-fade');
    expect(reduce.slice(0, reduce.indexOf('\n}\n'))).not.toContain('translateX');
    const motion = css.slice(css.indexOf('@media (prefers-reduced-motion: no-preference) {\n  [data-slide'));
    expect(motion.slice(0, motion.indexOf('\n}\n'))).toContain('cal-page-from-right');
  });
  it('a mostly vertical drag changes nothing', () => {
    render(<CalendarView {...baseProps} />);
    open('Day');
    swipe(screen.getByTestId('calendar-body'), [200, 200], [260, 420]);
    expect(heading()).toBe('April 8, 2026');
  });
});

describe('CalendarView: doodles', () => {
  it('circles today, and only today', () => {
    render(<CalendarView {...baseProps} />);
    const circles = screen.getAllByTestId('doodle-circle');
    expect(circles).toHaveLength(1);
    expect(circles[0].closest('button')).toHaveTextContent('8');
  });

  it('in a month without today there is no underline; the picked day is circled in the accent, with no filled tint', () => {
    render(<CalendarView {...baseProps} />);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    const picked = screen.getByRole('button', { name: /^1/, pressed: true });
    expect(picked).toHaveTextContent('1');
    expect(picked.className).not.toContain('bg-primary');
    expect(within(picked).getByTestId('doodle-circle').querySelector('path')!.getAttribute('stroke')).toContain('--primary');
    expect(screen.getAllByTestId('doodle-circle')).toHaveLength(1);
  });

  it('circles the picked day (not a tint); today, no longer picked, is underlined', () => {
    render(<CalendarView {...baseProps} />);
    fireEvent.click(screen.getByRole('button', { name: /^14/ }));
    const day = screen.getByRole('button', { name: /^14/ });
    expect(day.className).not.toContain('bg-primary');
    expect(within(day).getByTestId('doodle-circle').querySelector('path')!.getAttribute('stroke')).toContain('--primary');
    const today = screen.getByRole('button', { name: /^8/ });
    expect(within(today).queryByTestId('doodle-circle')).toBeNull();
    expect(within(today).getByTestId('doodle-underline')).toBeInTheDocument();
    expect(screen.getAllByTestId('doodle-circle')).toHaveLength(1);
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

describe('ViewSwitcher default-view control', () => {
  it('uses a hand-drawn pin instead of a star glyph and fills it once set', async () => {
    const { render, screen, fireEvent } = await import('@testing-library/react');
    const { ViewSwitcher } = await import('@/components/Calendar/ViewSwitcher');
    try { localStorage.removeItem('calendar-default-view'); } catch { /* ignore */ }
    render(<ViewSwitcher viewMode="week" onViewModeChange={() => {}} onSetDefault={() => {}} />);
    const btn = screen.getByRole('button', { name: 'Set as default view' });
    expect(btn.textContent).not.toMatch(/[★☆]/);
    expect(screen.getByTestId('default-view-pin').getAttribute('data-filled')).toBe('false');
    fireEvent.click(btn);
    // After the brief check mark the pin comes back filled.
    expect(screen.getByRole('button', { name: 'Default view' })).toBeInTheDocument();
  });
});
