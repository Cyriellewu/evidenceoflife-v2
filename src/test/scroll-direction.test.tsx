import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nextSwitcherState } from '@/lib/scrollDirection';
import { TodaySwitcherDock } from '@/components/TodaySwitcherDock';

vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en' }) }));

describe('nextSwitcherState', () => {
  it('collapses after reading down past the threshold and expands on scrolling back up', () => {
    expect(nextSwitcherState('expanded', 20, 120)).toBe('collapsed');
    expect(nextSwitcherState('collapsed', -20, 100)).toBe('expanded');
  });
  it('ignores jitter under the threshold', () => {
    expect(nextSwitcherState('expanded', 5, 50)).toBe('expanded');
    expect(nextSwitcherState('collapsed', -5, 50)).toBe('collapsed');
  });
  it('is always expanded at the top', () => {
    expect(nextSwitcherState('collapsed', 30, 0)).toBe('expanded');
  });
});

describe('TodaySwitcherDock', () => {
  beforeEach(() => localStorage.setItem('plan-mobile-pane', 'timeline'));
  const props = { pane: 'timeline' as const, todayMode: 'plan' as const, onTodayModeChange: vi.fn(), onExpand: vi.fn() };

  it('expanded: full switcher is interactive, chip is hidden from assistive tech', () => {
    render(<TodaySwitcherDock {...props} state="expanded" />);
    expect(screen.getByTestId('today-switcher-dock')).toHaveAttribute('data-state', 'expanded');
    expect(screen.getByRole('tab', { name: 'Timeline' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('today-switcher-chip')).toHaveAttribute('aria-hidden', 'true');
  });

  it('collapsed: shows the current pane as a chip that expands on tap', () => {
    const onExpand = vi.fn();
    render(<TodaySwitcherDock {...props} onExpand={onExpand} state="collapsed" />);
    expect(screen.getByTestId('today-switcher-dock')).toHaveAttribute('data-state', 'collapsed');
    const chip = screen.getByTestId('today-switcher-chip');
    expect(chip).toHaveAccessibleName(/Timeline/);
    expect(chip).toHaveAttribute('aria-hidden', 'false');
    fireEvent.click(chip);
    expect(onExpand).toHaveBeenCalled();
  });
});
