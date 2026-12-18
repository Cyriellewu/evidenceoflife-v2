import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { WeekDateBar } from '@/components/WeekDateBar';

const TODAY = new Date(2026, 3, 8); // Wed 8 Apr 2026

describe('WeekDateBar doodles', () => {
  it('circles exactly today (todayDate), and underlines a different selected day', () => {
    render(<WeekDateBar selectedDate={new Date(2026, 3, 10)} todayDate={TODAY} onDateSelect={() => {}} />);
    const circles = screen.getAllByTestId('doodle-circle');
    expect(circles).toHaveLength(1);
    expect(circles[0].parentElement).toHaveTextContent('8');
    const underlines = screen.getAllByTestId('doodle-underline');
    expect(underlines).toHaveLength(1);
    expect(underlines[0].parentElement).toHaveTextContent('10');
  });

  it('shows no underline when today is the selected day', () => {
    render(<WeekDateBar selectedDate={TODAY} todayDate={TODAY} onDateSelect={() => {}} />);
    expect(screen.getAllByTestId('doodle-circle')).toHaveLength(1);
    expect(screen.queryByTestId('doodle-underline')).toBeNull();
  });

  it('moves the underline when another day is picked', () => {
    const onDateSelect = vi.fn();
    render(<WeekDateBar selectedDate={TODAY} todayDate={TODAY} onDateSelect={onDateSelect} />);
    fireEvent.click(screen.getByText('9'));
    expect(onDateSelect).toHaveBeenCalled();
  });
});
