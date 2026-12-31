import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { TodayModeToggle } from '@/components/TodayModeToggle';
import { LanguageProvider } from '@/hooks/useLanguage';
import { PLAN_MOBILE_PANE_EVENT, readPlanMobilePane, writePlanMobilePane } from '@/components/PlanPaneSwitcher';

function renderToggle(mode: 'plan' | 'recap', onChange = vi.fn()) {
  localStorage.setItem('app-language', 'en');
  render(<LanguageProvider><TodayModeToggle mode={mode} onChange={onChange} /></LanguageProvider>);
  return onChange;
}

describe('TodayModeToggle', () => {
  it('marks the current mode and switches to the other one', () => {
    const onChange = renderToggle('plan');
    // Same words as the phone's Tasks | Timeline | Recap switch (pm-18).
    expect(screen.getByRole('tab', { name: 'Tasks' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByRole('tab', { name: 'Recap' }));
    expect(onChange).toHaveBeenCalledWith('recap');
  });

  it('does nothing when the current mode is tapped again', () => {
    const onChange = renderToggle('recap');
    fireEvent.click(screen.getByRole('tab', { name: 'Recap' }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('moves to the other mode with the arrow keys', () => {
    const onChange = renderToggle('plan');
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Tasks' }), { key: 'ArrowRight' });
    expect(onChange).toHaveBeenCalledWith('recap');
  });

  describe('narrow desktop window (withTimeline)', () => {
    function renderWide(mode: 'plan' | 'recap', onChange = vi.fn()) {
      localStorage.setItem('app-language', 'en');
      render(<LanguageProvider><TodayModeToggle mode={mode} onChange={onChange} withTimeline /></LanguageProvider>);
      return onChange;
    }

    it("shows the phone's three words and switches the Plan pane", () => {
      writePlanMobilePane('list');
      const onChange = renderWide('plan');
      expect(screen.getAllByRole('tab').map(t => t.textContent)).toEqual(['Tasks', 'Timeline', 'Recap']);
      expect(screen.getByRole('tab', { name: 'Tasks' })).toHaveAttribute('aria-selected', 'true');
      const seen = vi.fn();
      window.addEventListener(PLAN_MOBILE_PANE_EVENT, seen);
      fireEvent.click(screen.getByRole('tab', { name: 'Timeline' }));
      window.removeEventListener(PLAN_MOBILE_PANE_EVENT, seen);
      expect(readPlanMobilePane()).toBe('timeline');
      expect(seen).toHaveBeenCalled();
      expect(screen.getByRole('tab', { name: 'Timeline' })).toHaveAttribute('aria-selected', 'true');
      expect(onChange).not.toHaveBeenCalled();
      writePlanMobilePane('list');
    });

    it('from Recap, Timeline goes back to Plan on the timeline pane', () => {
      writePlanMobilePane('list');
      const onChange = renderWide('recap');
      expect(screen.getByRole('tab', { name: 'Recap' })).toHaveAttribute('aria-selected', 'true');
      fireEvent.click(screen.getByRole('tab', { name: 'Timeline' }));
      expect(onChange).toHaveBeenCalledWith('plan');
      expect(readPlanMobilePane()).toBe('timeline');
      writePlanMobilePane('list');
    });
  });
});
