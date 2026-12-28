import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { PlanListModeToggle, PLAN_LIST_MODE_KEY, readPlanListMode } from '@/components/PlanListModeToggle';

describe('PlanListModeToggle', () => {
  beforeEach(() => { try { localStorage.removeItem(PLAN_LIST_MODE_KEY); } catch { /* ignore */ } });

  it('is a quiet segmented icon pair with named tabs: no glass, border or underline mark (owner, 2026-12-28)', () => {
    render(<PlanListModeToggle />);
    const list = screen.getByRole('tablist', { name: /List layout|列表布局/ });
    expect(list.className).not.toMatch(/glass|border/);
    expect(screen.queryByTestId('sliding-thumb')).toBeNull();
    expect(screen.queryByTestId('plan-list-mode-mark')).toBeNull();
    // The current segment is a faint step, not a coloured fill.
    expect(screen.getByTestId('plan-list-mode-flat').className).toMatch(/bg-foreground\/\[0\.09\]/);
    expect(screen.getByTestId('plan-list-mode-grouped').className).not.toMatch(/bg-foreground/);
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
