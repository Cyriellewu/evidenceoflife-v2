import { render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/components/StorageImage', () => ({
  StorageImage: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} />,
}));

import { MonthDayCell } from '@/components/Calendar/MonthDayCell';
import { DEFAULT_MONTH_STYLE, getMonthStyle, parseMonthStyle, resetMonthStyleForTests } from '@/lib/monthStyle';

type CellProps = React.ComponentProps<typeof MonthDayCell>;
const cell = (props: Partial<CellProps> = {}) =>
  render(
    <MonthDayCell day={new Date('2026-04-08T12:00:00')} inMonth isToday={false} isSelected={false} photo={null} count={0} onSelect={vi.fn()} onOpenDay={vi.fn()} {...props} />,
  );
const photoDay: Partial<CellProps> = { photo: '/p/a.webp', morePhotos: 9, count: 4, categories: ['work', 'food'] };

afterEach(() => {
  resetMonthStyleForTests();
  window.history.replaceState(null, '', '/');
});

describe('?monthStyle= parsing', () => {
  it('accepts a, b and c and falls back to the default for anything else', () => {
    expect(parseMonthStyle('a')).toBe('a');
    expect(parseMonthStyle('b')).toBe('b');
    expect(parseMonthStyle('c')).toBe('c');
    expect(parseMonthStyle('B')).toBe('b');
    expect(parseMonthStyle(null)).toBe(DEFAULT_MONTH_STYLE);
    expect(parseMonthStyle('zzz')).toBe(DEFAULT_MONTH_STYLE);
    expect(DEFAULT_MONTH_STYLE).toBe('a');
  });

  it('reads the URL once and keeps it after in-app navigation drops the query', () => {
    window.history.replaceState(null, '', '/demo-app?monthStyle=c');
    expect(getMonthStyle()).toBe('c');
    window.history.replaceState(null, '', '/demo-app');
    expect(getMonthStyle()).toBe('c');
    resetMonthStyleForTests();
    expect(getMonthStyle()).toBe(DEFAULT_MONTH_STYLE);
  });
});

describe('no look writes a photo count that reads like a date', () => {
  for (const look of ['a', 'b', 'c'] as const) {
    it(`look ${look}: no "+n" / "9+" badge, the only number is the date`, () => {
      cell({ ...photoDay, look });
      expect(screen.queryByTestId('month-day-more')).toBeNull();
      expect(screen.getByTestId('month-day-cell').textContent).toBe('8');
      expect(screen.getByTestId('month-day-cell')).toHaveAttribute('data-look', look);
    });
  }
});

describe('look a: the photo is the day', () => {
  it('fills a tile with the cover, writes the date on a paper corner of it, and shows more photos as print edges behind', () => {
    cell({ ...photoDay, look: 'a' });
    const tile = screen.getByTestId('month-day-photo');
    expect(tile.querySelector('img')).toHaveAttribute('src', '/p/a.webp');
    const label = screen.getByTestId('month-day-num');
    expect(label).toHaveTextContent('8');
    expect(tile.parentElement!.contains(label)).toBe(true);
    expect(label.className).not.toContain('rounded-full');
    expect(screen.getAllByTestId('month-day-edge')).toHaveLength(2);
  });

  it('one photo: no edges; picked: one hand-drawn loop around the whole tile, not just the numeral', () => {
    cell({ photo: '/p/a.webp', morePhotos: 0, count: 1, isSelected: true, look: 'a' });
    expect(screen.queryAllByTestId('month-day-edge')).toHaveLength(0);
    const loop = screen.getByTestId('month-day-loop');
    expect(loop.parentElement!.contains(screen.getByTestId('month-day-photo'))).toBe(true);
    expect(screen.queryByTestId('doodle-circle')).toBeNull();
  });

  it('a day without photos keeps the plain numeral, the ring and one mark', () => {
    cell({ count: 2, categories: ['work'], isSelected: true, look: 'a' });
    expect(screen.queryByTestId('month-day-photo')).toBeNull();
    expect(screen.getByTestId('doodle-circle')).toBeInTheDocument();
    expect(screen.getByTestId('month-day-marks').children).toHaveLength(1);
  });
});

describe('look b: a small stack of prints under the circled date', () => {
  it('stacks one print per photo up to three; only the front print loads an image', () => {
    cell({ ...photoDay, look: 'b', isSelected: true });
    const stack = screen.getByTestId('month-day-stack');
    expect(within(stack).getAllByTestId('month-day-print')).toHaveLength(3);
    expect(stack.querySelectorAll('img')).toHaveLength(1);
    expect(screen.getByTestId('doodle-circle')).toBeInTheDocument();
  });

  it('two photos make two prints, one makes one', () => {
    const { unmount } = cell({ photo: '/p/a.webp', morePhotos: 1, count: 1, look: 'b' });
    expect(screen.getAllByTestId('month-day-print')).toHaveLength(2);
    unmount();
    cell({ photo: '/p/a.webp', morePhotos: 0, count: 1, look: 'b' });
    expect(screen.getAllByTestId('month-day-print')).toHaveLength(1);
  });
});

describe('look c: ink marks only, photos stay on the day page', () => {
  it('loads no image; a photo day gets photo corners and one ink dot per top activity (max 3)', () => {
    cell({ ...photoDay, categories: ['work', 'food', 'exercise', 'social'], look: 'c' });
    const c = screen.getByTestId('month-day-cell');
    expect(c.querySelector('img')).toBeNull();
    expect(c).toHaveAttribute('data-kind', 'photo');
    expect(screen.getByTestId('month-day-photo-mark')).toBeInTheDocument();
    expect(screen.getAllByTestId('month-day-dot')).toHaveLength(3);
  });

  it('entries without photos: dots only; an empty day: nothing', () => {
    const { unmount } = cell({ count: 2, categories: ['work'], look: 'c' });
    expect(screen.getAllByTestId('month-day-dot')).toHaveLength(1);
    expect(screen.queryByTestId('month-day-photo-mark')).toBeNull();
    unmount();
    cell({ look: 'c' });
    expect(screen.getByTestId('month-day-cell').querySelector('svg')).toBeNull();
  });
});
