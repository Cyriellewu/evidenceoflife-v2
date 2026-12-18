import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/components/StorageImage', () => ({
  StorageImage: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} />,
}));

import { MonthDayCell } from '@/components/Calendar/MonthDayCell';
import { MonthDayPage } from '@/components/Calendar/MonthDayPage';
import { dueTitlesByDay } from '@/lib/upcomingGlance';

const cell = (props: Partial<React.ComponentProps<typeof MonthDayCell>> = {}) =>
  render(
    <MonthDayCell day={new Date('2026-04-12T12:00:00')} inMonth isToday={false} isSelected={false} photos={[]} count={0} onSelect={vi.fn()} onOpenDay={vi.fn()} {...props} />,
  );

describe('month wall deadline marks', () => {
  it('draws a flag on a day with a deadline, and none otherwise', () => {
    const { unmount } = cell({ hasDue: true });
    expect(screen.getByTestId('doodle-flag')).toBeInTheDocument();
    expect(screen.getByTestId('month-day-cell')).toHaveAttribute('data-due', 'true');
    unmount();
    cell();
    expect(screen.queryByTestId('doodle-flag')).toBeNull();
  });

  it('keeps the photo thumbnail alongside the flag', () => {
    cell({ hasDue: true, photos: ['/p/a.webp'], count: 1 });
    expect(screen.getByTestId('month-day-photo')).toBeInTheDocument();
    expect(screen.getByTestId('doodle-flag')).toBeInTheDocument();
  });

  it('keeps overdue deadlines off the wall and groups titles by day', () => {
    const now = new Date('2026-04-10T09:00:00');
    const map = dueTitlesByDay(
      [
        { id: '1', title: 'Old', due_date: '2026-04-08' },
        { id: '2', title: 'Essay', due_date: '2026-04-12' },
        { id: '3', title: 'Rent', due_date: '2026-04-12' },
      ],
      now,
    );
    expect(map.has('2026-04-08')).toBe(false);
    expect(map.get('2026-04-12')).toEqual(['Essay', 'Rent']);
  });

  it('writes the day deadlines on the day page', () => {
    render(<MonthDayPage date={new Date('2026-04-12T12:00:00')} lang="en" items={[]} dues={['Essay', 'Rent']} onPrev={vi.fn()} onNext={vi.fn()} onOpenItem={vi.fn()} onAddToDay={vi.fn()} />);
    expect(screen.getByTestId('month-day-dues')).toHaveTextContent('Due: Essay');
    expect(screen.getByTestId('month-day-dues')).toHaveTextContent('Due: Rent');
  });
});
