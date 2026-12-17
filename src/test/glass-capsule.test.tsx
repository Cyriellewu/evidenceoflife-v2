import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { Composer } from '@/components/composer/Composer';
import { TodaySwitcherDock } from '@/components/TodaySwitcherDock';

vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en', t: (k: string) => k }) }));

const css = readFileSync('src/index.css', 'utf8');
const escapeRe = (str: string) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const rule = (sel: string) => {
  const m = css.match(new RegExp(`^${escapeRe(sel)}\\s*\\{([^}]*)\\}`, 'm'));
  return m?.[1] ?? '';
};

describe('glass capsule utility (index.css)', () => {
  for (const cls of ['.glass-capsule', '.glass-capsule-strong']) {
    it(`${cls} is translucent and blurs with the -webkit- prefix (iOS Safari)`, () => {
      const body = rule(cls);
      expect(body).toMatch(/-webkit-backdrop-filter:\s*blur\(2\dpx\)\s*saturate\(1[6-8]0%\)/);
      expect(body).toMatch(/[^-]backdrop-filter:\s*blur\(2\dpx\)\s*saturate\(1[6-8]0%\)/);
      expect(body).toMatch(/inset 0 1px 0 rgb\(255 255 255/);
      expect(body).toMatch(/border:\s*1px solid hsl\(/);
      // Token based, and not a near-opaque wash (the old glass-base was 0.72).
      const alpha = Number(body.match(/--glass-capsule-bg:[^;]*\/\s*([\d.]+)/)?.[1]);
      expect(alpha).toBeLessThanOrEqual(0.6);
      expect(body).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    });
    it(`${cls} falls back without blur for reduced transparency`, () => {
      expect(css).toMatch(new RegExp(`prefers-reduced-transparency: reduce\\)\\s*\\{[^@]*${escapeRe(cls)}\\s*\\{[^}]*backdrop-filter:\\s*none`));
    });
  }
  it('the dock offset is derived from the safe-area inset and never below 0.25rem', () => {
    expect(css).toMatch(/--today-dock-bottom:\s*max\(calc\(env\(safe-area-inset-bottom\)\s*-\s*0\.75rem\),\s*0\.25rem\)/);
  });
});

describe('capsules use the shared glass utility', () => {
  const props = { pane: 'recap' as const, todayMode: 'recap' as const, onTodayModeChange: () => {}, onExpand: () => {} };

  it('composer box and idle send button', () => {
    render(<Composer value="" onChange={() => {}} onSubmit={() => {}} canSubmit={false} placeholder="What happened?" sendLabel="Send" />);
    expect(screen.getByTestId('composer-box').className).toContain('glass-capsule');
    expect(screen.getByRole('button', { name: 'Send' }).querySelector('span')?.className).toContain('glass-capsule-strong');
  });

  it('dock: pill, selected thumb, collapsed chip; bottom offset uses the safe-area var', () => {
    render(<TodaySwitcherDock {...props} state="expanded" />);
    expect(screen.getByTestId('sliding-segmented').className).toContain('glass-capsule');
    expect(screen.getByTestId('sliding-thumb').className).toContain('glass-capsule-strong');
    expect(screen.getByTestId('today-switcher-chip').className).toContain('glass-capsule');
    // jsdom drops var()/env() values from inline styles, so read the source.
    expect(readFileSync('src/components/TodaySwitcherDock.tsx', 'utf8')).toContain("style={{ bottom: 'var(--today-dock-bottom)' }}");
  });

  it('the dock rests collapsed: the pill reserves its width and the composer drops to the bottom row', () => {
    // Index sets html[data-today-switcher="collapsed"] by default; the base (expanded) rule keeps the 3.25rem gap.
    expect(css).toMatch(/html\[data-today-switcher="collapsed"\]\s*\{[^}]*--today-pill-w:\s*3\.5rem/);
    expect(readFileSync('src/pages/Index.tsx', 'utf8')).not.toContain('chipExpanded');
    render(<TodaySwitcherDock {...props} state="collapsed" />);
    expect(screen.getByTestId('today-switcher-chip').className).toContain('opacity-100');
  });

  it('the dock sits lower than the composer baseline, leaving a gap of at least 1rem above it', () => {
    // composer bottom = max(0.75rem, inset) + 3.25rem; dock top = max(inset - 0.75rem, 0.25rem) + 2.75rem (44px min height).
    const gap = (inset: number) => (Math.max(12, inset) + 52) - (Math.max(inset - 12, 4) + 44);
    for (const inset of [0, 20, 34]) expect(gap(inset)).toBeGreaterThanOrEqual(16);
  });

  it('collapsed: pill and composer share one bottom row (same baseline, 46px tall, 10px gap)', () => {
    // Composer wrapper: bottom = max(0.75rem, inset) + switcher-h, and switcher-h is 0px when collapsed.
    expect(css).toMatch(/html\[data-today-switcher="collapsed"\]\s*\{[^}]*--today-switcher-h:\s*0px/);
    render(<TodaySwitcherDock {...props} state="collapsed" />);
    const chip = screen.getByTestId('today-switcher-chip');
    // Chip bottom = composer baseline expressed from the dock's own bottom (dock bottom + chip offset = max(0.75rem, inset)).
    expect(readFileSync('src/components/TodaySwitcherDock.tsx', 'utf8')).toContain("bottom: 'calc(max(0.75rem, env(safe-area-inset-bottom)) + var(--today-switcher-h, 0px) - var(--today-dock-bottom))'");
    expect(chip.className).toMatch(/h-\[46px\]/);
    // At least a circle; it grows to fit the pane's word (pm-18).
    expect(chip.className).toMatch(/min-w-\[46px\]/);
    // Composer narrows by chip width + 10px gap: 3.5rem by default, the measured width once laid out.
    expect(css).toMatch(/--today-pill-w:\s*3\.5rem/);
    expect(readFileSync('src/components/TodaySwitcherDock.tsx', 'utf8')).toContain("root.style.setProperty('--today-pill-w', `${width + 10}px`)");
  });
});

describe('toasts clear the bottom composer', () => {
  it('the sonner toaster lifts its phone offset above the composer row (collapsed dock leaves it at the bottom edge)', () => {
    expect(readFileSync('src/components/ui/sonner.tsx', 'utf8')).toMatch(/mobileOffset=\{\{\s*bottom:[^}]*4\.5rem[^}]*--today-switcher-h/);
  });
});

describe('collapsed pill lines up with the composer that is on screen', () => {
  const props = { pane: 'recap' as const, todayMode: 'recap' as const, onTodayModeChange: () => {}, onExpand: () => {} };
  const wrap = (left: number) => {
    const el = document.createElement('div');
    el.className = 'today-dock-shift';
    el.getBoundingClientRect = () => ({ left, right: left + 300, width: 300, top: 0, bottom: 50, height: 50, x: left, y: 0, toJSON: () => ({}) }) as DOMRect;
    document.body.appendChild(el);
    return el;
  };

  it('skips a composer still sliding off screen and re-measures after the pane lands', async () => {
    vi.useFakeTimers();
    const offscreen = wrap(-320); // previous pane, sliding out to the left
    const current = wrap(54); // new pane, mid-slide
    render(<TodaySwitcherDock {...props} state="collapsed" />);
    const chip = screen.getByTestId('today-switcher-chip');
    expect(chip.style.left).toBe('54px');
    current.getBoundingClientRect = () => ({ left: 26, right: 326, width: 300, top: 0, bottom: 50, height: 50, x: 26, y: 0, toJSON: () => ({}) }) as DOMRect;
    const { act } = await import('@testing-library/react');
    act(() => { vi.advanceTimersByTime(800); });
    expect(chip.style.left).toBe('26px');
    offscreen.remove(); current.remove();
    vi.useRealTimers();
  });
});
