import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { nextSwitcherState } from '@/lib/scrollDirection';
import { writePlanMobilePane } from '@/components/PlanPaneSwitcher';
import { TodaySwitcherDock } from '@/components/TodaySwitcherDock';

vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en' }) }));

describe('nextSwitcherState', () => {
  it('collapses after reading down past the threshold and expands on scrolling back up', () => {
    expect(nextSwitcherState('expanded', 20, 120)).toBe('collapsed');
    expect(nextSwitcherState('collapsed', -30, 100)).toBe('expanded');
  });
  it('stays collapsed on small upward jitter (< expand threshold)', () => {
    expect(nextSwitcherState('collapsed', -20, 100)).toBe('collapsed');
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
  beforeEach(() => writePlanMobilePane('timeline'));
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

describe('collapse direction and inline placement', () => {
  const props = { todayMode: 'plan' as const, onTodayModeChange: vi.fn(), onExpand: vi.fn() };

  it('scrolling DOWN collapses, scrolling UP expands (never inverted)', () => {
    // Positive delta = the user scrolled down.
    expect(nextSwitcherState('expanded', 40, 300)).toBe('collapsed');
    expect(nextSwitcherState('collapsed', -40, 260)).toBe('expanded');
    expect(nextSwitcherState('expanded', -40, 260)).toBe('expanded');
    expect(nextSwitcherState('collapsed', 40, 300)).toBe('collapsed');
  });

  it('the collapsed pill shows the current mode icon', () => {
    for (const pane of ['list', 'timeline', 'recap'] as const) {
      const { unmount } = render(<TodaySwitcherDock {...props} pane={pane} state="collapsed" />);
      expect(screen.getByTestId('switcher-doodle')).toHaveAttribute('data-pane', pane);
      unmount();
    }
  });

  it('the pill sits on the composer row: bottom-anchored from the same baseline, not below the input', () => {
    render(<TodaySwitcherDock {...props} pane="list" state="collapsed" />);
    const chip = screen.getByTestId('today-switcher-chip');
    // Pinned to the composer's baseline (0.75rem / safe inset), at the left edge.
    // (jsdom drops calc() with env(), so read the source for the offset.)
    expect(readFileSync('src/components/TodaySwitcherDock.tsx', 'utf8')).toContain("bottom: 'calc(max(0.75rem, env(safe-area-inset-bottom)) - var(--today-dock-bottom))'");
    // Absolutely positioned inside the dock strip, never in a row beneath the input.
    expect(chip.className).toContain('absolute');
    expect(chip.style.left).toBe('8px'); // falls back to the gutter until a composer wrapper is measured
    expect(chip.className).toContain('glass-capsule');
  });

  it('reserves the pill width beside the input and drops the input to the bottom when collapsed', () => {
    const css = readFileSync('src/index.css', 'utf8');
    expect(css).toMatch(/html\[data-today-switcher="collapsed"\]\s*\{[^}]*--today-switcher-h:\s*0px[^}]*--today-pill-w:\s*3\.5rem/);
    // Expanded: the dock hugs the bottom, the input keeps a clear gap above it (3.25rem).
    expect(css).toMatch(/html\[data-today-switcher\]\s*\{\s*--today-switcher-h:\s*3\.25rem/);
    expect(css).toMatch(/\.today-dock-shift\s*\{[^}]*padding-left:\s*var\(--today-pill-w/);
    expect(css).toMatch(/prefers-reduced-motion: reduce\)\s*\{\s*\.today-dock-shift\s*\{\s*transition:\s*none/);
  });

  it('both fixed composers follow the shared inline-shift class', () => {
    for (const f of ['src/components/views/TodayView.tsx', 'src/components/views/PlanView.tsx']) {
      expect(readFileSync(f, 'utf8')).toContain('today-dock-shift fixed');
    }
  });
});
