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
    const onSelect = vi.fn();
    render(<DayAgendaList items={items} variant={8} zh={false} onSelect={onSelect} />);
    const rows = screen.getAllByTestId('month-day-agenda-item');
    expect(rows).toHaveLength(3);
    for (const r of rows) expect(within(r).getAllByTestId('doodle-node')).toHaveLength(1);
    expect(screen.getAllByTestId('doodle-wavy-line')).toHaveLength(1);
    expect(rows.map(r => r.textContent)).toEqual([
      expect.stringMatching(/^09:00.*Standup.*Event/),
      expect.stringMatching(/^11:30.*Wrote notes.*a few lines.*Moment/),
      expect.stringMatching(/^Pay rent.*Task/),
    ]);
    fireEvent.click(within(rows[1]).getByRole('button'));
    expect(onSelect).toHaveBeenCalledTimes(1);
  });
});
