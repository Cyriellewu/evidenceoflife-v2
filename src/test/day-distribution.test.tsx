import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { axisHours, bucketDayDistribution, describeBucket } from '@/components/views/today/dayDistribution';
import { DayDistributionChart } from '@/components/views/today/DayDistributionChart';

const it_ = (s: number, e: number, tag: string, color = '#111') => ({ startMin: s, endMin: e, tag, color });

describe('bucketDayDistribution', () => {
  it('splits one item across buckets and uses wake..bed as the range', () => {
    const d = bucketDayDistribution([it_(8 * 60 + 30, 10 * 60 + 15, 'focus')], { wakeMin: 8 * 60, bedMin: 20 * 60 });
    expect(d.rangeStartMin).toBe(480);
    expect(d.rangeEndMin).toBe(1200);
    expect(d.bucketMin).toBe(30);
    const mins = d.buckets.map(b => b.totalMin);
    expect(mins.slice(0, 5)).toEqual([0, 30, 30, 30, 15]);
    expect(mins.slice(5).every(m => m === 0)).toBe(true);
  });

  it('does not double-count overlapping items and keeps per-tag split', () => {
    const d = bucketDayDistribution(
      [it_(9 * 60, 9 * 60 + 40, 'focus'), it_(9 * 60 + 30, 10 * 60, 'life')],
      { wakeMin: 6 * 60, bedMin: 24 * 60 },
    );
    expect(d.bucketMin).toBe(60);
    const b = d.buckets.find(x => x.startMin === 540)!;
    expect(b.totalMin).toBe(60);
    expect(b.segments.map(s => [s.tag, s.min])).toEqual([['focus', 40], ['life', 20]]);
    expect(describeBucket(b)).toBe('09:00–10:00 · 1h (focus 40m, life 20m)');
  });

  it('clamps an item that crosses midnight at 24:00', () => {
    const d = bucketDayDistribution([it_(23 * 60, 26 * 60, 'life')], { wakeMin: 6 * 60, bedMin: 24 * 60 });
    expect(d.rangeEndMin).toBe(1440);
    expect(d.buckets[d.buckets.length - 1].totalMin).toBe(60);
    expect(d.buckets.reduce((n, b) => n + b.totalMin, 0)).toBe(60);
  });

  it('widens the range for items outside wake..bed and gives instants a 5 minute floor', () => {
    const d = bucketDayDistribution([it_(5 * 60 + 10, 5 * 60 + 10, 'life')], { wakeMin: 8 * 60, bedMin: 23 * 60 });
    expect(d.rangeStartMin).toBe(300);
    expect(d.buckets[0].totalMin).toBe(5);
  });

  it('falls back to 06:00-24:00 for an invalid range', () => {
    const d = bucketDayDistribution([], { wakeMin: 600, bedMin: 300 });
    expect([d.rangeStartMin, d.rangeEndMin]).toEqual([360, 1440]);
    expect(axisHours(d)).toEqual([6, 12, 18, 24]);
  });
});

describe('DayDistributionChart', () => {
  it('shows a tooltip for the hovered column and renders nothing when empty', () => {
    const d = bucketDayDistribution([it_(9 * 60, 9 * 60 + 42, 'focus', 'red')], { wakeMin: 6 * 60, bedMin: 24 * 60 });
    const { rerender, container } = render(<DayDistributionChart distribution={d} />);
    const col = screen.getAllByTestId('day-distribution-col')[3];
    fireEvent.mouseEnter(col);
    expect(screen.getByTestId('day-distribution-tooltip')).toHaveTextContent('09:00–10:00 · 42m (focus 42m)');
    rerender(<DayDistributionChart distribution={bucketDayDistribution([])} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('draws one doodle segment per category with proportional heights and a hand-drawn baseline', () => {
    const d = bucketDayDistribution(
      [it_(9 * 60, 9 * 60 + 20, 'focus', 'red'), it_(9 * 60 + 20, 10 * 60, 'life', 'blue')],
      { wakeMin: 6 * 60, bedMin: 24 * 60 },
    );
    render(<DayDistributionChart distribution={d} />);
    expect(screen.getByTestId('day-distribution')).toHaveAttribute('data-style', 'doodle');
    expect(screen.getByTestId('doodle-distribution')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByTestId('doodle-distribution-baseline')).toHaveClass('doodle-wipe');
    const segs = screen.getAllByTestId('day-distribution-seg');
    expect(segs.map(s => [s.getAttribute('data-tag'), s.getAttribute('data-min'), s.getAttribute('data-col')])).toEqual([
      ['life', '40', '3'],
      ['focus', '20', '3'],
    ]);
    expect(segs[0].querySelector('path')).toHaveAttribute('fill', 'blue');
    expect(segs[1].querySelector('path')).toHaveAttribute('fill', 'red');
    // Accessible summary and per-column labels carry the same values.
    expect(screen.getByText(/1h recorded between 06:00 and 24:00; busiest 09:00–10:00/)).toBeInTheDocument();
    expect(screen.getAllByTestId('day-distribution-col')[3]).toHaveAttribute('aria-label', '09:00–10:00 · 1h (life 40m, focus 20m)');
  });
});
