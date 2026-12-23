import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PlanUpcomingGlance, readDuesLayout } from '@/components/views/PlanUpcomingGlance';
import { WeekDateBar } from '@/components/WeekDateBar';
import { LanguageProvider } from '@/hooks/useLanguage';
import { dueDayKeys, pickUpcoming, type GlanceDue } from '@/lib/upcomingGlance';

beforeEach(() => { localStorage.clear(); localStorage.setItem('app-language', 'en'); });
afterEach(cleanup);

const NOW = new Date('2026-04-08T12:00:00'); // a Wednesday
const due = (id: string, title: string, due_date: string): GlanceDue => ({ id, title, due_date });

const renderGlance = (items: GlanceDue[], extra: Partial<Parameters<typeof PlanUpcomingGlance>[0]> = {}) =>
  render(
    <LanguageProvider>
      <PlanUpcomingGlance items={items} now={NOW} upcomingLabel="Upcoming" onViewDues={vi.fn()} {...extra} />
    </LanguageProvider>,
  );

describe('Plan shows the next deadlines without a tap', () => {
  it('lists up to 3 nearest open dues with relative labels and counts the rest', () => {
    const dues = [
      { id: '5', title: 'Later', due_date: '2026-05-20', is_completed: false, habit_category: null },
      { id: '2', title: 'Essay', due_date: '2026-04-10', is_completed: false, habit_category: null },
      { id: '1', title: 'Rent', due_date: '2026-04-09', is_completed: false, habit_category: null },
      { id: '4', title: 'Done one', due_date: '2026-04-08', is_completed: true, habit_category: null },
      { id: '6', title: 'A habit', due_date: '2026-04-08', is_completed: false, habit_category: 'sport' },
      { id: '3', title: 'Visa', due_date: '2026-04-15', is_completed: false, habit_category: null },
    ];
    renderGlance(pickUpcoming(dues));
    const lines = screen.getAllByTestId('plan-due-line');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toHaveTextContent('Rent');
    expect(lines[0]).toHaveTextContent('tomorrow');
    expect(lines[1]).toHaveTextContent('Essay');
    expect(lines[1]).toHaveTextContent('Fri');
    expect(lines[1]).not.toHaveTextContent('in 2 days');
    expect(lines[2]).toHaveTextContent('Visa');
    expect(lines[2]).toHaveTextContent('Apr 15');
    expect(screen.queryByText('Done one')).toBeNull();
    expect(screen.queryByText('A habit')).toBeNull();
    expect(screen.getByRole('button', { name: 'Upcoming' })).toHaveTextContent('all · +1 more');
  });

  it('one date word per due, and "all" is its own line, not glued to a due (layout a, the default)', () => {
    renderGlance([due('1', 'Essay', '2026-04-10'), due('2', 'Rent', '2026-04-11')]);
    const lines = screen.getAllByTestId('plan-due-line');
    const all = screen.getByRole('button', { name: 'Upcoming' });
    expect(screen.getByTestId('plan-shortcuts')).toHaveAttribute('data-layout', 'a');
    lines.forEach(l => expect(l).not.toContainElement(all));
    expect(all).toHaveTextContent(/^all$/);
    expect(lines[0].textContent).toBe('EssayFri');
    expect(lines[1].textContent).toBe('RentSat');
    // No thumbtack beside the list: owner read it as an overdue dot.
    expect(screen.getByTestId('plan-shortcuts').querySelector('svg')).toBeNull();
    // "what to eat?" no longer lives in Plan's glance.
    expect(screen.queryByRole('button', { name: 'What to eat' })).toBeNull();
  });

  it('layout b writes one sentence: Due: title (date) · title (date), then "all"', () => {
    renderGlance([due('1', 'Library books', '2026-04-07'), due('2', 'Essay', '2026-04-10')], { layout: 'b' });
    const strip = screen.getByTestId('plan-shortcuts');
    expect(strip).toHaveAttribute('data-layout', 'b');
    expect(strip.textContent).toBe('Due: Library books (yesterday) · Essay (Fri)all');
  });

  it('layout c puts the date word in the margin before each title', () => {
    renderGlance([due('1', 'Essay', '2026-04-10')], { layout: 'c' });
    expect(screen.getByTestId('plan-shortcuts')).toHaveAttribute('data-layout', 'c');
    expect(screen.getByTestId('plan-due-line').textContent).toBe('FriEssay');
    expect(screen.getByRole('button', { name: 'Upcoming' })).toBeInTheDocument();
  });

  it('?dues= picks the layout, anything else falls back to a', () => {
    expect(readDuesLayout('?dues=b')).toBe('b');
    expect(readDuesLayout('?dues=c')).toBe('c');
    expect(readDuesLayout('?dues=x')).toBe('a');
    expect(readDuesLayout('')).toBe('a');
  });

  it('Chinese: weekday words and full-width punctuation in the sentence layout', () => {
    localStorage.setItem('app-language', 'zh');
    renderGlance([due('1', '还书', '2026-04-07'), due('2', '论文', '2026-04-10')], { layout: 'b' });
    expect(screen.getByTestId('plan-shortcuts').textContent).toBe('截止：还书（昨天） · 论文（周五）全部');
  });

  it('an overdue due gets the warning tone, an upcoming one does not', () => {
    renderGlance([due('1', 'Library books', '2026-04-07'), due('2', 'Essay', '2026-04-10')]);
    const [late, ok] = screen.getAllByTestId('plan-due-line');
    expect(late).toHaveAttribute('data-overdue', 'true');
    expect(within(late).getByText('yesterday').className).toContain('text-destructive');
    expect(ok).not.toHaveAttribute('data-overdue');
    expect(within(ok).getByText('Fri').className).not.toContain('text-destructive');
  });

  it('"all" calls onViewDues', () => {
    const onViewDues = vi.fn();
    renderGlance([due('1', 'Essay', '2026-04-10')], { onViewDues });
    fireEvent.click(screen.getByRole('button', { name: 'Upcoming' }));
    expect(onViewDues).toHaveBeenCalledTimes(1);
  });

  it('with nothing due the quiet line is itself the way in to all the dues', () => {
    const onViewDues = vi.fn();
    renderGlance([], { onViewDues });
    const line = screen.getByTestId('plan-nothing-due');
    expect(line).toHaveTextContent('nothing due this week');
    expect(line.tagName).toBe('BUTTON');
    expect(line.className).toContain('min-h-11');
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.queryByText(/^all/)).toBeNull();
    fireEvent.click(line);
    expect(onViewDues).toHaveBeenCalledTimes(1);
  });

  it('with nothing due and no due list to open, it stays a plain line', () => {
    renderGlance([], { onViewDues: undefined });
    expect(screen.getByTestId('plan-nothing-due').tagName).toBe('P');
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('the week strip flags days with a due', () => {
  it('draws a flag only under the days that have an open deadline', () => {
    const marks = dueDayKeys([due('1', 'Essay', '2026-04-10'), due('2', 'Rent', '2026-04-11')]);
    const { container } = render(<LanguageProvider><WeekDateBar selectedDate={NOW} todayDate={NOW} dueMarks={marks} onDateSelect={() => {}} /></LanguageProvider>);
    const flagged = Array.from(container.querySelectorAll('button')).filter(b => b.querySelector('[data-testid="doodle-flag"]'));
    expect(flagged.map(b => b.textContent)).toEqual(['Fri10', 'Sat11']);
  });

  it('shows no flags when no marks are passed', () => {
    const { container } = render(<WeekDateBar selectedDate={NOW} todayDate={NOW} onDateSelect={() => {}} />);
    expect(container.querySelector('[data-testid="doodle-flag"]')).toBeNull();
  });
});
