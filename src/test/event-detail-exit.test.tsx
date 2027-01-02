import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render } from '@testing-library/react';
import type { ReactNode } from 'react';

// Smoothness audit #3: the Calendar event card used to be unmounted by its
// parents, so the sheet never saw open=false and vanished in one frame. It now
// stays mounted with open=false through the exit, then lets go.
const seen: Array<{ open: boolean; label?: string }> = [];
vi.mock('@/components/sheet/SheetShell', () => ({
  SheetShell: ({ open, label, children }: { open: boolean; label?: string; children: ReactNode }) => {
    seen.push({ open, label });
    return <div data-testid="shell" data-open={String(open)}>{children}</div>;
  },
}));

import { EventDetailPopup, type CalendarEvent } from '@/components/Calendar/EventDetailPopup';

const ev = (id: string, title: string): CalendarEvent => ({ id, title, startHour: 9, startMinute: 0, durationMinutes: 30, type: 'todo' });

describe('EventDetailPopup exit', () => {
  afterEach(() => { vi.useRealTimers(); seen.length = 0; });

  it('keeps the last event mounted with open=false while the close plays, then unmounts', () => {
    vi.useFakeTimers();
    const { rerender, queryByTestId } = render(<EventDetailPopup event={ev('a', 'Morning reset')} onClose={() => {}} />);
    expect(queryByTestId('shell')).toHaveAttribute('data-open', 'true');
    rerender(<EventDetailPopup event={null} onClose={() => {}} />);
    expect(queryByTestId('shell')).toHaveAttribute('data-open', 'false');
    expect(seen.at(-1)).toEqual({ open: false, label: 'Morning reset' });
    act(() => { vi.advanceTimersByTime(500); });
    expect(queryByTestId('shell')).toBeNull();
  });

  it('reopening during the exit shows the new event and cancels the unmount', () => {
    vi.useFakeTimers();
    const { rerender, queryByTestId } = render(<EventDetailPopup event={ev('a', 'Morning reset')} onClose={() => {}} />);
    rerender(<EventDetailPopup event={null} onClose={() => {}} />);
    act(() => { vi.advanceTimersByTime(100); });
    rerender(<EventDetailPopup event={ev('b', 'Lunch')} onClose={() => {}} />);
    act(() => { vi.advanceTimersByTime(1000); });
    expect(queryByTestId('shell')).toHaveAttribute('data-open', 'true');
    expect(seen.at(-1)).toEqual({ open: true, label: 'Lunch' });
  });

  it('renders nothing before anything was opened', () => {
    const { queryByTestId } = render(<EventDetailPopup event={null} onClose={() => {}} />);
    expect(queryByTestId('shell')).toBeNull();
  });
});
