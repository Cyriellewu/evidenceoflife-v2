import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { DayDetailSheet } from '@/components/DayDetail/DayDetailSheet';
import type { Moment } from '@/types';

// The calendar day sheet (owner, 2026-12-24): an empty day must not show the old
// leftovers (an "Edit" that only opened the add form, the expand toggle, a second ×)
// nor the boxed clock + two lines + big pill; one quiet line and one text "Add moment".
const day = new Date(2026, 11, 24);

const moment = {
  id: 'm1',
  date: '2026-12-24',
  text: 'Coffee by the canal',
  photos: [],
  createdAt: new Date(2026, 11, 24, 9, 30).toISOString(),
} as unknown as Moment;

describe('DayDetailSheet', () => {
  it('empty day: one line and one add button, no edit/expand leftovers, one close', () => {
    const onOpenDay = vi.fn();
    render(<DayDetailSheet open onOpenChange={() => {}} date={day} moments={[]} onAddMoment={() => {}} onOpenDay={onOpenDay} />);

    expect(screen.getByTestId('day-sheet-empty')).toHaveTextContent(/Nothing here yet|这一天还是空白/);
    expect(screen.queryByRole('button', { name: /^(Edit|编辑)$/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Expand panel|Restore panel/ })).toBeNull();
    expect(screen.getAllByRole('button', { name: /^(Close|关闭)$/ })).toHaveLength(1);
    expect(screen.queryByText(/Nothing recorded yet|This day is still blank/)).toBeNull();

    // The single add affordance opens the form in place.
    fireEvent.click(screen.getByTestId('day-sheet-add'));
    expect(screen.getByPlaceholderText(/What did you do\?|做了什么？/)).toBeInTheDocument();
    expect(screen.queryByTestId('day-sheet-empty')).toBeNull();

    // The date title is the one way to the full Day view.
    fireEvent.click(screen.getByTestId('day-sheet-open-day'));
    expect(onOpenDay).toHaveBeenCalledWith(day);
  });

  it('day with moments: lists them and keeps a text add button, no edit pill', () => {
    render(<DayDetailSheet open onOpenChange={() => {}} date={day} moments={[moment]} onAddMoment={() => {}} />);
    expect(screen.getByText('Coffee by the canal')).toBeInTheDocument();
    expect(screen.queryByTestId('day-sheet-empty')).toBeNull();
    expect(screen.getByTestId('day-sheet-add')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^(Edit|编辑)$/ })).toBeNull();
    expect(screen.queryByTestId('day-sheet-open-day')).toBeNull();
  });
});
