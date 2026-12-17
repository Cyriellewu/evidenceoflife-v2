import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PlanUpcomingGlance } from '@/components/views/PlanUpcomingGlance';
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
      <PlanUpcomingGlance items={items} now={NOW} upcomingLabel="Upcoming" foodLabel="What to eat" onViewDues={vi.fn()} onOpenFood={vi.fn()} {...extra} />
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
    expect(lines[1]).toHaveTextContent('Fri · in 2 days');
    expect(lines[2]).toHaveTextContent('Visa');
    expect(lines[2]).toHaveTextContent('Apr 15');
    expect(screen.queryByText('Done one')).toBeNull();
    expect(screen.queryByText('A habit')).toBeNull();
    expect(screen.getByRole('button', { name: 'Upcoming' })).toHaveTextContent('all · +1 more');
  });

  it('"all ›" closes the last due line and "what to eat?" shares the text column', () => {
    renderGlance([due('1', 'Essay', '2026-04-10'), due('2', 'Rent', '2026-04-11')]);
    const lines = screen.getAllByTestId('plan-due-line');
    const all = screen.getByRole('button', { name: 'Upcoming' });
    expect(lines[1]).toContainElement(all);
    expect(lines[0]).not.toContainElement(all);
    // No dot between a title and its date: the date's muted ink already separates them.
    expect(lines[0].textContent).toBe('EssayFri · in 2 days');
    const grid = screen.getByTestId('plan-shortcuts');
    expect(grid.className).toContain('grid-cols-[1.25rem_minmax(0,1fr)]');
    expect(screen.getByRole('button', { name: 'What to eat' }).parentElement?.parentElement).toBe(grid);
  });

  it('an overdue due gets the warning tone, an upcoming one does not', () => {
    renderGlance([due('1', 'Library books', '2026-04-07'), due('2', 'Essay', '2026-04-10')]);
    const [late, ok] = screen.getAllByTestId('plan-due-line');
    expect(late).toHaveAttribute('data-overdue', 'true');
    expect(within(late).getByText('yesterday').className).toContain('text-destructive');
    expect(ok).not.toHaveAttribute('data-overdue');
    expect(within(ok).getByText(/in 2 days/).className).not.toContain('text-destructive');
  });

  it('"all" calls onViewDues and "what to eat?" calls the food opener', () => {
    const onViewDues = vi.fn();
    const onOpenFood = vi.fn();
    renderGlance([due('1', 'Essay', '2026-04-10')], { onViewDues, onOpenFood });
    fireEvent.click(screen.getByRole('button', { name: 'Upcoming' }));
    expect(onViewDues).toHaveBeenCalledTimes(1);
    expect(onOpenFood).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'What to eat' }));
    expect(onOpenFood).toHaveBeenCalledTimes(1);
  });

  it('with nothing due it writes one quiet line (not a button) next to "all"', () => {
    renderGlance([]);
    const line = screen.getByTestId('plan-nothing-due');
    expect(line).toHaveTextContent('nothing due this week');
    expect(line.closest('button')).toBeNull();
    expect(screen.queryAllByTestId('plan-due-line')).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Upcoming' })).toHaveTextContent('all');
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
