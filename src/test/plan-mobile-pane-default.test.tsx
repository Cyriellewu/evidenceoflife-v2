import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { LanguageProvider } from '@/hooks/useLanguage';
import { PlanPaneSwitcher, readPlanMobilePane, writePlanMobilePane } from '@/components/PlanPaneSwitcher';

describe('phone Plan pane default', () => {
  beforeEach(() => {
    localStorage.clear();
    writePlanMobilePane('list');
  });

  it('opens on Tasks', () => {
    expect(readPlanMobilePane()).toBe('list');
    render(<LanguageProvider><PlanPaneSwitcher /></LanguageProvider>);
    expect(screen.getByRole('tab', { name: /Tasks|任务/ })).toHaveAttribute('aria-selected', 'true');
  });

  it('ignores a pane left in localStorage by an earlier visit', () => {
    localStorage.setItem('plan-mobile-pane', 'timeline');
    expect(readPlanMobilePane()).toBe('list');
  });

  it('keeps in-session switching and resets to Tasks on request', () => {
    render(<LanguageProvider><PlanPaneSwitcher /></LanguageProvider>);
    act(() => writePlanMobilePane('timeline'));
    expect(readPlanMobilePane()).toBe('timeline');
    expect(screen.getByRole('tab', { name: /Timeline|时间轴/ })).toHaveAttribute('aria-selected', 'true');
    act(() => writePlanMobilePane('list'));
    expect(screen.getByRole('tab', { name: /Tasks|任务/ })).toHaveAttribute('aria-selected', 'true');
  });
});
