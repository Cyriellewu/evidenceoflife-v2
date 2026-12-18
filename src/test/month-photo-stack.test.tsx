import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/components/StorageImage', () => ({
  StorageImage: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} />,
}));

import { MonthDayCell } from '@/components/Calendar/MonthDayCell';
import { dayStackPhotos } from '@/lib/calendarMonth';

type CellProps = React.ComponentProps<typeof MonthDayCell>;
const cell = (props: Partial<CellProps> = {}) =>
  render(
    <MonthDayCell day={new Date('2026-04-08T12:00:00')} inMonth isToday={false} isSelected={false} photos={[]} count={0} onSelect={vi.fn()} onOpenDay={vi.fn()} {...props} />,
  );

describe('dayStackPhotos', () => {
  it('puts the cover first, then the other photos in time order, at most three, no repeats or blanks', () => {
    expect(dayStackPhotos(undefined)).toEqual([]);
    expect(dayStackPhotos([{ photos: [] }])).toEqual([]);
    expect(dayStackPhotos([
      { photos: ['b.jpg', ' '], createdAt: '2026-04-08T12:00:00' },
      { photos: ['a.jpg', 'a2.jpg'], createdAt: '2026-04-08T08:00:00' },
      { photos: ['k.jpg', 'b.jpg'], createdAt: '2026-04-08T15:00:00', isSpecial: true },
    ])).toEqual(['k.jpg', 'a.jpg', 'a2.jpg']);
  });
});

describe('month day with photos: a small circled stack of prints', () => {
  const many = ['/p/1.webp', '/p/2.webp', '/p/3.webp'];

  it('stacks one real print per photo (max three), the cover in front with the date on its paper corner', () => {
    cell({ photos: many, count: 4 });
    const stack = screen.getByTestId('month-day-stack');
    const prints = screen.getAllByTestId('month-day-print');
    expect(prints).toHaveLength(3);
    expect(stack.querySelectorAll('img')).toHaveLength(3);
    const front = screen.getByTestId('month-day-photo');
    expect(front.querySelector('img')).toHaveAttribute('src', '/p/1.webp');
    expect(front.contains(screen.getByTestId('month-day-num'))).toBe(true);
    expect(screen.getByTestId('month-day-num')).toHaveTextContent('8');
    expect(screen.getByTestId('month-day-num').className).not.toContain('rounded-full');
    // The front print is painted last, on top of the others.
    expect(prints[prints.length - 1].parentElement).toBe(front);
  });

  it('the only number in the cell is the date: no "+n" or "9+"', () => {
    cell({ photos: many, count: 12 });
    expect(screen.getByTestId('month-day-cell').textContent).toBe('8');
    expect(screen.queryByTestId('month-day-more')).toBeNull();
  });

  it('one photo is one print', () => {
    cell({ photos: ['/p/1.webp'], count: 1 });
    expect(screen.getAllByTestId('month-day-print')).toHaveLength(1);
  });

  it('picked: one hand-drawn loop round the whole stack, not a ring on the numeral', () => {
    cell({ photos: many, count: 3, isSelected: true });
    const loop = screen.getByTestId('month-day-loop');
    expect(loop.parentElement).toBe(screen.getByTestId('month-day-stack'));
    expect(loop.querySelector('path')!.getAttribute('stroke')).toContain('--primary');
    expect(screen.queryByTestId('doodle-circle')).toBeNull();
  });

  it('today, not picked: an underline under the stack', () => {
    cell({ photos: many, count: 3, isToday: true });
    expect(screen.getByTestId('month-day-stack').contains(screen.getByTestId('doodle-underline'))).toBe(true);
  });

  it('a day without photos keeps the plain numeral, the ring and one mark', () => {
    cell({ count: 2, categories: ['work'], isSelected: true });
    expect(screen.queryByTestId('month-day-stack')).toBeNull();
    expect(screen.getByTestId('doodle-circle')).toBeInTheDocument();
    expect(screen.getByTestId('month-day-marks').children).toHaveLength(1);
  });
});
