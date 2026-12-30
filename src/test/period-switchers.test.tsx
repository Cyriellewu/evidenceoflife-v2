import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en', t: (k: string) => k }) }));

import { PeriodSwitcher } from '@/components/PeriodSwitcher';
import { ViewSwitcher } from '@/components/Calendar/ViewSwitcher';
import { MemoryHorizonsCard } from '@/components/views/today/MemoryHorizonsCard';
import { PERIODS, PERIODS_WITH_DAY } from '@/lib/periods';

const labels = (root: HTMLElement) => within(root).getAllByRole('tab').map(t => t.textContent);

describe('one period set everywhere', () => {
  it('has no Quarter: Week / Month / Year, and Day only where a day makes sense', () => {
    expect([...PERIODS]).toEqual(['week', 'month', 'year']);
    expect([...PERIODS_WITH_DAY]).toEqual(['day', 'week', 'month', 'year']);
  });

  it('PeriodSwitcher renders the given set as the slashed words (no underline) and reports a pick', () => {
    const onChange = vi.fn();
    render(<PeriodSwitcher value="week" periods={PERIODS} onChange={onChange} ariaLabel="Period" />);
    const list = screen.getByRole('tablist', { name: 'Period' });
    expect(labels(list)).toEqual(['Week', 'Month', 'Year']);
    expect(list).toHaveTextContent('Week/Month/Year');
    expect(list.className).toContain('font-handwriting');
    expect(screen.queryByTestId('sliding-ink')).toBeNull();
    expect(screen.queryByTestId('sliding-thumb')).toBeNull();
    // A 44px target on a phone.
    expect(within(list).getByRole('tab', { name: 'Week' }).className).toContain('min-h-[44px]');
    fireEvent.click(within(list).getByRole('tab', { name: 'Year' }));
    expect(onChange).toHaveBeenCalledWith('year');
    // Arrow keys still move between periods.
    fireEvent.keyDown(within(list).getByRole('tab', { name: 'Week' }), { key: 'ArrowRight' });
    expect(onChange).toHaveBeenLastCalledWith('month');
  });

  it('Calendar switches Day / Week / Month / Year through the shared switcher', () => {
    render(<ViewSwitcher viewMode="month" onViewModeChange={() => {}} />);
    expect(labels(screen.getByTestId('calendar-view-switcher'))).toEqual(['Day', 'Week', 'Month', 'Year']);
  });

  it('Revisit switches Week / Month / Year through the shared switcher', () => {
    render(<MemoryHorizonsCard moments={[]} selectedDate={new Date(2026, 3, 8)} />);
    expect(labels(screen.getByTestId('horizon-tabs'))).toEqual(['Week', 'Month', 'Year']);
  });
});
