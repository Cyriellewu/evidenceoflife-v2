import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CalendarView } from '@/components/views/CalendarView';
import { dayCoverPhoto, stepFocusDay } from '@/lib/calendarMonth';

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

/** A one-finger drag as real touch events (jsdom has no Touch constructor). */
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

const mo = (id: string, date: string, time: string, extra: Record<string, unknown> = {}) => ({
  id, date, text: `Note ${id}`, createdAt: `${date}T${time}:00`, tags: [], photos: [] as string[], ...extra,
});
const record = (date: string, moments: unknown[]) => [date, { date, moments, hasPhotos: false }] as const;

// Local paths, so StorageImage uses them as-is (no storage lookup).
const dayRecords = new Map([
  record('2026-04-08', [
    mo('early', '2026-04-08', '08:00', { photos: ['/p/early.jpg'] }),
    mo('kept', '2026-04-08', '12:00', { photos: ['/p/kept.jpg', '/p/kept2.jpg'], isSpecial: true }),
  ]),
  record('2026-04-10', [mo('plain', '2026-04-10', '09:00'), mo('plain2', '2026-04-10', '10:00')]),
  record('2026-04-30', [mo('last', '2026-04-30', '09:00', { text: 'Month end', photos: ['/p/apr30.jpg'] })]),
  record('2026-05-01', [mo('first', '2026-05-01', '09:00', { text: 'Month start' })]),
  record('2026-03-31', [mo('outside', '2026-03-31', '09:00', { photos: ['/p/outside.jpg'] })]),
]) as never;
const props = { dayRecords, getMomentsForDate: () => [], todos: [], initialDate: new Date(2026, 3, 8) };
const cell = (n: number) => screen.getAllByTestId('month-day-cell').find(c => c.getAttribute('data-kind') !== 'blank' && c.querySelector('span')?.textContent === String(n))!;
const heading = () => screen.getByRole('heading', { level: 1 }).textContent;
const pageDate = () => screen.getByTestId('month-day-page').getAttribute('data-date');

// CPU-heavy, not timing-dependent: the day-page tests are synchronous (no
// timers, no async waits). The cost is Testing Library's role queries on the
// full CalendarView: each getByRole runs jsdom getComputedStyle per element
// (~1-1.6 ms idle, measured; ~250 ms per query here), so "next / previous day"
// takes ~0.7 s idle and 8-9 s on a contended CI box. Give the file headroom
// instead of letting the 5 s default fail a correct test.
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
});

describe('dayCoverPhoto / stepFocusDay', () => {
  it('prefers a kept moment, then the earliest with photos; null without any', () => {
    expect(dayCoverPhoto(undefined)).toBeNull();
    expect(dayCoverPhoto([{ photos: [] }])).toBeNull();
    expect(dayCoverPhoto([
      { photos: ['b.jpg'], createdAt: '2026-04-08T12:00:00' },
      { photos: ['a.jpg'], createdAt: '2026-04-08T08:00:00' },
    ])).toBe('a.jpg');
    expect(dayCoverPhoto([
      { photos: ['a.jpg'], createdAt: '2026-04-08T08:00:00' },
      { photos: ['k.jpg', 'k2.jpg'], createdAt: '2026-04-08T12:00:00', isSpecial: true },
    ])).toBe('k.jpg');
  });
  it('steps a day and reports a month crossing', () => {
    expect(stepFocusDay(new Date(2026, 3, 30), 1)).toMatchObject({ crossesMonth: true });
    expect(stepFocusDay(new Date(2026, 3, 30), 1).date.getDate()).toBe(1);
    expect(stepFocusDay(new Date(2026, 4, 1), -1).date.getDate()).toBe(30);
    expect(stepFocusDay(new Date(2026, 3, 8), 1).crossesMonth).toBe(false);
  });
});

describe('Month photo wall', () => {
  it('a day with photos is a small stack of real prints, cover in front with the date on its paper corner, never a "+n"; the kept moment wins', () => {
    render(<CalendarView {...props} />);
    const c = cell(8);
    expect(c).toHaveAttribute('data-kind', 'photo');
    const front = within(c).getByTestId('month-day-photo');
    const img = front.querySelector('img')!;
    expect(img.getAttribute('src')).toBe('/p/kept.jpg');
    expect(img).toHaveAttribute('loading', 'lazy');
    expect(img.className).toContain('object-cover');
    // The only number in the cell is the date (the old "9+" read like a second date).
    expect(c.textContent).toBe('8');
    expect(within(c).queryByTestId('month-day-more')).toBeNull();
    expect(within(front).getByTestId('month-day-num')).toHaveTextContent('8');
    // Three photos on the 8th: three prints, the cover first then the rest in time order; one photo: one print.
    const srcs = Array.from(within(c).getByTestId('month-day-stack').querySelectorAll('img')).map(i => i.getAttribute('src'));
    expect(srcs.sort()).toEqual(['/p/early.jpg', '/p/kept.jpg', '/p/kept2.jpg']);
    expect(within(cell(30)).getAllByTestId('month-day-print')).toHaveLength(1);
    // Tilted by at most 2 degrees.
    const tilt = Number(/rotate\((-?[\d.]+)deg\)/.exec(front.getAttribute('style') ?? '')![1]);
    expect(Math.abs(tilt)).toBeGreaterThan(0);
    expect(Math.abs(tilt)).toBeLessThanOrEqual(2);
    // No thick white polaroid border.
    expect(front.outerHTML).not.toMatch(/border-white|border-\[3px\]|border-b-\[7px\]|bg-white/);
  });

  it('the numeral is plain text in one type size on days without a photo; on a photo day it is a paper corner, never a filled circle', () => {
    render(<CalendarView {...props} />);
    for (const n of [10, 12]) {
      const num = Array.from(cell(n).querySelectorAll('span')).find(el => el.textContent === String(n) && el.children.length <= 1)!;
      expect(num.className).toContain('text-subhead');
      expect(num.className).not.toMatch(/rounded-full|bg-/);
    }
    expect(within(cell(8)).getByTestId('month-day-num').className).not.toContain('rounded-full');
    expect(cell(8).querySelector('.bg-gradient-to-b')).toBeNull();
  });

  it('a day with entries but no photo gets exactly one mark (a doodle or a dot) in an activity colour: no colour blob, no image', () => {
    render(<CalendarView {...props} />);
    const c = cell(10);
    expect(c).toHaveAttribute('data-kind', 'marks');
    expect(within(c).queryByTestId('doodle-blob')).toBeNull();
    expect(within(c).queryByTestId('doodle-node')).toBeNull();
    expect(within(c).queryAllByTestId('month-day-doodle').length + within(c).queryAllByTestId('month-day-dot').length).toBe(1);
    expect(within(c).getByTestId('month-day-marks').children).toHaveLength(1);
    expect(c.querySelector('img')).toBeNull();
  });

  it('an empty day stays quiet: just its number', () => {
    render(<CalendarView {...props} />);
    const c = cell(12);
    expect(c).toHaveAttribute('data-kind', 'empty');
    expect(c.querySelector('svg')).toBeNull();
    expect(c.querySelector('img')).toBeNull();
  });

  it('loads photos for the shown month only: days of the neighbouring months stay blank', () => {
    render(<CalendarView {...props} />);
    const grid = screen.getByTestId('month-grid');
    expect(grid.querySelectorAll('img')).toHaveLength(4); // Apr 8 (three prints) and Apr 30, not Mar 31
    expect(grid.querySelector('img[src="/p/outside.jpg"]')).toBeNull();
    expect(grid.querySelector('img[src="/p/apr30.jpg"]')).not.toBeNull();
  });

  it('circles the picked day in the primary accent (no filled tint): a photo day gets one loop around the whole print; today is underlined only when not picked', () => {
    render(<CalendarView {...props} />);
    const stroke = (el: Element) => el.querySelector('path')!.getAttribute('stroke');
    // Today (the 8th, a photo day) is picked at first: one loop round date and photo, no underline.
    const loop = within(cell(8)).getByTestId('month-day-loop');
    expect(stroke(loop)).toContain('--primary');
    expect(loop.parentElement).toBe(within(cell(8)).getByTestId('month-day-stack'));
    expect(within(cell(8)).queryByTestId('doodle-underline')).toBeNull();
    fireEvent.click(cell(10));
    expect(stroke(within(cell(10)).getByTestId('doodle-circle'))).toContain('--primary');
    expect(cell(10).className).not.toContain('bg-primary');
    expect(within(cell(8)).queryByTestId('month-day-loop')).toBeNull();
    expect(within(cell(8)).getByTestId('doodle-underline')).toBeInTheDocument();
    expect(cell(10)).toHaveAttribute('aria-pressed', 'true');
    expect(cell(12).querySelector('[data-testid="doodle-circle"]')).toBeNull();
    expect(screen.getAllByTestId('doodle-circle')).toHaveLength(1);
    expect(screen.queryAllByTestId('month-day-loop')).toHaveLength(0);
  });

  it('keeps tap targets at least 44px tall', () => {
    render(<CalendarView {...props} />);
    expect(cell(8).className).toContain('min-h-[3.75rem]');
  });
});

describe('Month wall layout', () => {
  it('the month header sits on the page background, not on a separate filled slab', () => {
    render(<CalendarView {...props} />);
    const bar = screen.getByRole('heading', { level: 1 }).closest('.sticky')!;
    expect(bar.className).not.toMatch(/(^|\s)bg-background(\s|$)/);
    expect(bar.className).toContain('bg-transparent');
  });

  it('draws faint pencil rules between the weeks without taking a grid cell, and keeps marks inside their cell', () => {
    render(<CalendarView {...props} />);
    const rules = screen.getByTestId('month-rules');
    expect(rules.querySelectorAll('svg').length).toBeGreaterThanOrEqual(4);
    expect(rules.className).toContain('absolute');
    expect(screen.getAllByTestId('month-day-cell')).toHaveLength(35);
    expect(cell(8).className).toContain('items-center');
    expect(within(cell(8)).getByTestId('month-day-stack').className).not.toContain('absolute');
    const marks = within(cell(10)).getByTestId('month-day-marks');
    expect(marks.className).not.toContain('absolute');
    expect(marks.className).toContain('justify-center');
  });
});

describe('Month day page', () => {
  it('shows the picked day below the wall, with no strung-down agenda list', () => {
    render(<CalendarView {...props} />);
    expect(pageDate()).toBe('2026-04-08');
    expect(screen.queryByTestId('month-day-agenda')).toBeNull();
    fireEvent.click(cell(10));
    expect(pageDate()).toBe('2026-04-10');
    expect(screen.getByTestId('month-day-title')).toHaveTextContent('Fri, Apr 10');
    expect(screen.getByTestId('month-day-page')).toHaveTextContent('2 events');
  });

  it('reuses the phone Recap journal layout: prints under their words, small entries as diary lines', () => {
    render(<CalendarView {...props} />);
    const page = screen.getByTestId('month-day-page');
    expect(within(page).getByTestId('month-day-recap')).toBeInTheDocument();
    expect(within(page).getAllByTestId('recap-entry').length).toBeGreaterThanOrEqual(2);
    expect(within(page).getAllByTestId('recap-collage').length).toBeGreaterThanOrEqual(1);
    fireEvent.click(cell(10));
    const small = within(screen.getByTestId('month-day-page')).getAllByTestId('recap-entry');
    expect(small.length).toBeGreaterThanOrEqual(1);
    for (const e of small) expect(e).toHaveAttribute('data-look', 'written');
    expect(within(screen.getByTestId('month-day-page')).queryByTestId('recap-mini-card')).toBeNull();
  });

  it('an empty day is one quiet line and an Add action, not a big empty card', () => {
    render(<CalendarView {...props} />);
    fireEvent.click(cell(12));
    const page = screen.getByTestId('month-day-page');
    expect(page).not.toHaveTextContent('Tap to add something');
    const empty = within(page).getByTestId('month-day-empty');
    expect(empty.querySelectorAll('p')).toHaveLength(1);
    expect(empty.className).not.toMatch(/border-dashed|py-8/);
    expect(page.querySelector('.border-dashed')).toBeNull();
    expect(within(page).queryByText('No events')).toBeNull();
    expect(within(empty).getAllByRole('button')).toHaveLength(1);
    expect(within(empty).getByRole('button', { name: 'Add' })).toBeInTheDocument();
  });

  it('the page heading uses the same display face as the page title, not the handwriting face', () => {
    render(<CalendarView {...props} />);
    const cls = screen.getByTestId('month-day-title').className;
    expect(cls).toContain('font-display');
    expect(cls).not.toContain('font-handwriting');
  });

  it('next / previous day buttons step one day', () => {
    render(<CalendarView {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'Next day' }));
    expect(pageDate()).toBe('2026-04-09');
    fireEvent.click(screen.getByRole('button', { name: 'Previous day' }));
    fireEvent.click(screen.getByRole('button', { name: 'Previous day' }));
    expect(pageDate()).toBe('2026-04-07');
    expect(heading()).toBe('April 2026');
  });

  it('crossing a month edge moves the grid with the day, both ways', () => {
    render(<CalendarView {...props} />);
    fireEvent.click(cell(30));
    expect(pageDate()).toBe('2026-04-30');
    fireEvent.click(screen.getByRole('button', { name: 'Next day' }));
    expect(pageDate()).toBe('2026-05-01');
    expect(heading()).toBe('May 2026');
    expect(cell(1)).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Previous day' }));
    expect(pageDate()).toBe('2026-04-30');
    expect(heading()).toBe('April 2026');
    expect(cell(30)).toHaveAttribute('aria-pressed', 'true');
  });

  it('swiping the day page steps days and does not page the month; swiping past the edge moves the grid', () => {
    render(<CalendarView {...props} />);
    const page = screen.getByTestId('month-day-page');
    swipe(page, [300, 500], [80, 505]);
    expect(pageDate()).toBe('2026-04-09');
    expect(heading()).toBe('April 2026');
    swipe(page, [80, 500], [320, 502]);
    swipe(page, [80, 500], [320, 502]);
    expect(pageDate()).toBe('2026-04-07');
    expect(heading()).toBe('April 2026');
    fireEvent.click(cell(30));
    swipe(screen.getByTestId('month-day-page'), [300, 500], [80, 505]);
    expect(pageDate()).toBe('2026-05-01');
    expect(heading()).toBe('May 2026');
  });

  it('a sideways swipe anywhere in the day area (not only on the page itself) steps the day, never the month', () => {
    render(<CalendarView {...props} />);
    const scroller = screen.getByTestId('month-day-scroller');
    swipe(scroller, [300, 500], [80, 505]);
    expect(pageDate()).toBe('2026-04-09');
    expect(heading()).toBe('April 2026');
  });

  it('a vertical drag or a tiny move on the day page changes nothing', () => {
    render(<CalendarView {...props} />);
    const page = screen.getByTestId('month-day-page');
    swipe(page, [200, 400], [260, 640]);
    swipe(page, [200, 400], [190, 402]);
    expect(pageDate()).toBe('2026-04-08');
  });

  it('arrow keys step days, but not while typing in a field', () => {
    render(<CalendarView {...props} />);
    fireEvent.keyDown(screen.getByRole('button', { name: 'Next day' }), { key: 'ArrowRight' });
    expect(pageDate()).toBe('2026-04-09');
    fireEvent.keyDown(screen.getByRole('button', { name: 'Previous day' }), { key: 'ArrowLeft' });
    fireEvent.keyDown(cell(8), { key: 'ArrowLeft' });
    expect(pageDate()).toBe('2026-04-07');
    const input = document.createElement('input');
    screen.getByTestId('month-day-page').appendChild(input);
    fireEvent.keyDown(input, { key: 'ArrowRight' });
    expect(pageDate()).toBe('2026-04-07');
  });

  it('the page swipe surface is marked so the body month swipe leaves it alone; swiping the wall still pages months', () => {
    render(<CalendarView {...props} />);
    expect(screen.getByTestId('month-day-page')).toHaveAttribute('data-day-swipe');
    swipe(screen.getByTestId('month-grid'), [300, 300], [80, 305]);
    expect(heading()).toBe('May 2026');
  });
});
