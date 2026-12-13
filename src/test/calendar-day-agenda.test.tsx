import { describe, it, expect, vi } from 'vitest';
import { render, screen, within, fireEvent } from '@testing-library/react';

vi.mock('@/components/StorageImage', () => ({ StorageImage: () => null }));

import { DayAgendaList } from '@/components/Calendar/DayAgendaList';

const items = [
  { id: '1', label: 'Standup', color: '#111', type: 'imported' as const, timeLabel: '09:00' },
  { id: '2', label: 'Wrote notes', color: '#222', type: 'moment' as const, timeLabel: '11:30', detail: 'a few lines' },
  { id: '3', label: 'Pay rent', color: '#333', type: 'todo' as const },
];

describe('DayAgendaList', () => {
  it('draws one doodle node per item on one wavy line, in the order given, with time beside each', () => {
    const onSelectItem = vi.fn();
    render(<DayAgendaList items={items} variant={8} onSelectItem={onSelectItem} />);
    const rows = screen.getAllByTestId('month-day-agenda-item');
    expect(rows).toHaveLength(3);
    for (const r of rows) expect(within(r).getAllByTestId('doodle-node')).toHaveLength(1);
    expect(screen.getAllByTestId('doodle-wavy-line')).toHaveLength(1);
    expect(rows.map(r => r.textContent)).toEqual([
      expect.stringMatching(/^09:00.*Standup$/),
      expect.stringMatching(/^11:30.*Wrote notes.*a few lines$/),
      expect.stringMatching(/^Pay rent$/),
    ]);
    fireEvent.click(within(rows[1]).getByRole('button'));
    expect(onSelectItem).toHaveBeenCalledTimes(1);
    expect(onSelectItem).toHaveBeenCalledWith(items[1]);
  });

  it('does not print a type label (Moment/Task/Event) under each item', () => {
    render(<DayAgendaList items={items} variant={8} />);
    const text = screen.getByTestId('month-day-agenda').textContent ?? '';
    expect(text).not.toMatch(/Moment|Task|Event/);
  });

  it('has no chevrons, and a row without a handler does nothing', () => {
    const { container } = render(<DayAgendaList items={items} variant={8} />);
    expect(container.querySelector('.lucide-chevron-right')).toBeNull();
    fireEvent.click(screen.getAllByRole('button')[0]);
    expect(screen.getAllByTestId('month-day-agenda-item')).toHaveLength(3);
  });
});
