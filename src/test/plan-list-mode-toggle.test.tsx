import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { PlanListModeToggle, PLAN_LIST_MODE_KEY, readPlanListMode } from '@/components/PlanListModeToggle';

describe('PlanListModeToggle', () => {
  beforeEach(() => { try { localStorage.removeItem(PLAN_LIST_MODE_KEY); } catch { /* ignore */ } });

  it('is ink on the page (no glass pill) with named tabs, the current one underlined', () => {
    render(<PlanListModeToggle />);
    const list = screen.getByRole('tablist', { name: /List layout|列表布局/ });
    expect(list.className).not.toMatch(/glass|border|bg-/);
    expect(screen.queryByTestId('sliding-thumb')).toBeNull();
    expect(screen.getByTestId('plan-list-mode-flat').querySelector('[data-testid="plan-list-mode-mark"]')).not.toBeNull();
    expect(screen.getByTestId('plan-list-mode-grouped').querySelector('[data-testid="plan-list-mode-mark"]')).toBeNull();
    const [flat, grouped] = screen.getAllByRole('tab');
    expect(flat).toHaveAccessibleName();
    expect(grouped).toHaveAccessibleName();
    expect(flat).toHaveAttribute('aria-selected', 'true');
    expect(grouped).toHaveAttribute('aria-selected', 'false');
  });

  it('switches mode and persists it', () => {
    render(<PlanListModeToggle />);
    fireEvent.click(screen.getByTestId('plan-list-mode-grouped'));
    expect(screen.getByTestId('plan-list-mode-grouped')).toHaveAttribute('aria-selected', 'true');
    expect(readPlanListMode()).toBe('grouped');
  });

  it('compact mode stays a single flip button', () => {
    render(<PlanListModeToggle compact />);
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });
});
