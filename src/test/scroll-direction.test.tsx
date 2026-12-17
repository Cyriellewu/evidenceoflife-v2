import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { nextSwitcherState } from '@/lib/scrollDirection';
import { writePlanMobilePane } from '@/components/PlanPaneSwitcher';
import { TodaySwitcherDock } from '@/components/TodaySwitcherDock';

vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en' }) }));

describe('nextSwitcherState', () => {
  it('collapses after reading down past the threshold', () => {
    expect(nextSwitcherState('expanded', 20)).toBe('collapsed');
  });
  it('scrolling up never expands (only a tap does)', () => {
    expect(nextSwitcherState('collapsed', -30)).toBe('collapsed');
    expect(nextSwitcherState('collapsed', -500)).toBe('collapsed');
  });
  it('ignores jitter under the threshold', () => {
    expect(nextSwitcherState('expanded', 5)).toBe('expanded');
    expect(nextSwitcherState('collapsed', -5)).toBe('collapsed');
  });
  it('an expanded switcher stays expanded on upward scrolling', () => {
    expect(nextSwitcherState('expanded', -40)).toBe('expanded');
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

  it('expanded: picking a pane asks the dock to collapse', () => {
    const onCollapse = vi.fn();
    render(<TodaySwitcherDock {...props} onCollapse={onCollapse} state="expanded" />);
    fireEvent.click(screen.getByRole('tab', { name: 'Tasks' }));
    expect(onCollapse).toHaveBeenCalled();
  });

  it('collapsed: shows the current pane as a chip that expands on tap', () => {
    const onExpand = vi.fn();
    render(<TodaySwitcherDock {...props} onExpand={onExpand} state="collapsed" />);
    expect(screen.getByTestId('today-switcher-dock')).toHaveAttribute('data-state', 'collapsed');
    // Collapsed hides the full control from assistive tech.
    expect(screen.getByRole('tablist', { hidden: true })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Timeline' })).toBeNull();
    const chip = screen.getByTestId('today-switcher-chip');
    expect(chip).toHaveAccessibleName(/Timeline/);
    expect(chip).toHaveAttribute('aria-hidden', 'false');
    fireEvent.click(chip);
    expect(onExpand).toHaveBeenCalled();
  });
});

describe('collapse direction and inline placement', () => {
  const props = { todayMode: 'plan' as const, onTodayModeChange: vi.fn(), onExpand: vi.fn() };

  it('scrolling DOWN collapses, scrolling UP never expands', () => {
    // Positive delta = the user scrolled down.
    expect(nextSwitcherState('expanded', 40)).toBe('collapsed');
    expect(nextSwitcherState('collapsed', -40)).toBe('collapsed');
    expect(nextSwitcherState('expanded', -40)).toBe('expanded');
    expect(nextSwitcherState('collapsed', 40)).toBe('collapsed');
  });

  it('the collapsed pill shows the current pane\'s word (Tasks, Timeline, Recap), not an icon (pm-18)', () => {
    for (const [pane, word] of [['list', 'Tasks'], ['timeline', 'Timeline'], ['recap', 'Recap']] as const) {
      const { unmount } = render(<TodaySwitcherDock {...props} pane={pane} state="collapsed" />);
      const chip = screen.getByTestId('today-switcher-chip');
      expect(chip.textContent).toBe(word);
      expect(chip.querySelector('svg')).toBeNull();
      expect(chip.className).toContain('font-handwriting');
      expect(chip).toHaveAccessibleName(new RegExp(word));
      unmount();
    }
  });

  it('the pill sits on the composer row: bottom-anchored from the same baseline, not below the input', () => {
    render(<TodaySwitcherDock {...props} pane="list" state="collapsed" />);
    const chip = screen.getByTestId('today-switcher-chip');
    // Pinned to the composer's baseline (0.75rem / safe inset), at the left edge.
    // (jsdom drops calc() with env(), so read the source for the offset.)
    expect(readFileSync('src/components/TodaySwitcherDock.tsx', 'utf8')).toContain("bottom: 'calc(max(0.75rem, env(safe-area-inset-bottom)) + var(--today-switcher-h, 0px) - var(--today-dock-bottom))'");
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
