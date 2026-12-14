import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { authValue } = vi.hoisted(() => ({
  authValue: { user: { id: 'demo-user' }, isDemo: true, authReady: true },
}));
vi.mock('@/integrations/supabase/client', async () => {
  const { createSupabaseMock } = await import('./helpers/supabaseMock');
  return { supabase: createSupabaseMock().supabase };
});
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => authValue }));

import { FloatingTimer, FocusTimerOverlay } from '@/components/FocusTimerOverlay';
import { DoodleTree, DOODLE_TREE_STAGES } from '@/components/DoodleTree';
import { LanguageProvider } from '@/hooks/useLanguage';
import { wobblyArc } from '@/lib/timeRing';
import { collectRunningTodos } from '@/lib/focusTimer';
import type { Todo } from '@/hooks/useTodos';

beforeEach(() => { localStorage.setItem('app-language', 'en'); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
const todo = (over: Partial<Todo> = {}): Todo =>
  ({
    id: 't1',
    title: 'Draft notes',
    is_completed: false,
    timer_started_at: minutesAgo(10),
    timer_ended_at: null,
    ...over,
  }) as Todo;

function renderOverlay(t: Todo) {
  return render(
    <LanguageProvider>
      <FocusTimerOverlay
        todo={t}
        onMinimize={() => {}}
        onComplete={() => {}}
        onSaveAndContinue={() => {}}
        onCancel={() => {}}
      />
    </LanguageProvider>,
  );
}

describe('focus ring is a hand-drawn marker stroke', () => {
  it('draws the fill along the same wobbly path as the sleep ring, filled via pathLength', () => {
    renderOverlay(todo());
    const fill = screen.getByTestId('focus-ring-progress');
    expect(fill.tagName.toLowerCase()).toBe('path');
    expect(fill).not.toHaveAttribute('r');
    expect(fill.getAttribute('d')).toBe(wobblyArc(-90, 270, 5));
    expect(fill.getAttribute('pathLength')).toBe('100');
    expect(fill.getAttribute('stroke-dasharray')).toBe('100');
    // 10 of 25 minutes = 40%: 60 of the 100 length units stay hidden.
    expect(Number(fill.getAttribute('stroke-dashoffset'))).toBeCloseTo(60, 0);
    expect(fill).toHaveAttribute('stroke-linecap', 'round');
  });

  it('the wobble is real: the path is not a perfect circle', () => {
    const d = wobblyArc(-90, 270, 5);
    const radii = [...d.matchAll(/[ML] ([\d.-]+) ([\d.-]+)/g)].map(m => Math.hypot(Number(m[1]) - 132, Number(m[2]) - 132));
    expect(Math.max(...radii) - Math.min(...radii)).toBeGreaterThan(2);
  });

  it('does not animate under prefers-reduced-motion', () => {
    renderOverlay(todo());
    const cls = screen.getByTestId('focus-ring-progress').getAttribute('class') ?? '';
    expect(cls).toContain('transition-[stroke-dashoffset]');
    expect(cls).toContain('motion-reduce:transition-none');
  });
});

describe('growth graphic is a doodle, not an emoji', () => {
  it('overlay shows the doodle tree for the current stage', () => {
    renderOverlay(todo({ timer_started_at: minutesAgo(15) }));
    const tree = screen.getByTestId('doodle-tree');
    expect(tree).toHaveAttribute('data-stage', '2');
    expect(document.body.textContent).not.toMatch(/[🌱🌿🌳🌲]/u);
  });

  it('keeps the stage · session · task line on one row inside the ring', () => {
    renderOverlay(todo({ timer_started_at: minutesAgo(15), progress: 65 } as Partial<Todo>));
    const row = screen.getByTitle('Task progress').parentElement!;
    expect(row.className).toContain('whitespace-nowrap');
    expect(row).toHaveTextContent(/task 65%/);
  });

  it('has a distinct drawing per stage and clamps out-of-range stages', () => {
    const drawings = new Set<string>();
    for (let s = 0; s < DOODLE_TREE_STAGES; s++) {
      const { container, unmount } = render(<DoodleTree stage={s} color="red" />);
      drawings.add(container.innerHTML);
      unmount();
    }
    expect(drawings.size).toBe(DOODLE_TREE_STAGES);
    render(<DoodleTree stage={99} color="red" />);
    expect(screen.getByTestId('doodle-tree')).toHaveAttribute('data-stage', String(DOODLE_TREE_STAGES - 1));
  });

  it('tree is purely decorative and static', () => {
    render(<DoodleTree stage={1} color="red" />);
    const svg = screen.getByTestId('doodle-tree');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg.querySelector('animate, animateTransform')).toBeNull();
  });

  it('overlay stage-change pop is switched off for reduced motion', () => {
    vi.useFakeTimers();
    const { rerender } = renderOverlay(todo({ timer_started_at: minutesAgo(1) }));
    rerender(
      <LanguageProvider>
        <FocusTimerOverlay
          todo={todo({ timer_started_at: minutesAgo(8) })}
          onMinimize={() => {}}
          onComplete={() => {}}
          onSaveAndContinue={() => {}}
          onCancel={() => {}}
        />
      </LanguageProvider>,
    );
    const wrap = screen.getByTestId('doodle-tree').parentElement as HTMLElement;
    expect(wrap.className).toContain('animate-scale-in');
    expect(wrap.className).toContain('motion-reduce:animate-none');
  });
});

describe('FloatingTimer chip', () => {
  it('compact (phone, other pages) is a small round badge: ring + sapling, no pill text', () => {
    render(
      <LanguageProvider>
        <FloatingTimer todo={todo({ timer_started_at: minutesAgo(12) })} isPaused={false} onClick={() => {}} onTogglePause={() => {}} compact />
      </LanguageProvider>,
    );
    const chip = document.querySelector('[data-floating-timer]') as HTMLElement;
    expect(chip).toHaveAttribute('data-compact', 'true');
    expect(chip.className).toContain('rounded-full');
    expect(chip.className).toMatch(/\bh-12\b/);
    expect(chip.className).toMatch(/\bw-12\b/);
    // Title and clock live in the accessible name, not on screen.
    expect(chip.getAttribute('aria-label')).toMatch(/^Draft notes · \d{2}:\d{2}/);
    expect(chip.textContent).toBe('');
    expect(screen.getByTestId('doodle-tree')).toBeInTheDocument();
    const ring = screen.getByTestId('floating-timer-ring');
    expect(ring).toHaveAttribute('pathLength', '100');
    expect(Number(ring.getAttribute('data-progress'))).toBeGreaterThan(0);
    // Pause lives in the full timer that the badge opens.
    expect(screen.queryByRole('button', { name: 'Pause' })).toBeNull();
  });

  it('compact badge opens the full timer on tap', () => {
    const onClick = vi.fn();
    render(
      <LanguageProvider>
        <FloatingTimer todo={todo()} isPaused={false} onClick={onClick} compact />
      </LanguageProvider>,
    );
    fireEvent.click(document.querySelector('[data-floating-timer]') as HTMLElement);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('regular chip still shows the title', () => {
    render(
      <LanguageProvider>
        <FloatingTimer todo={todo()} isPaused={false} onClick={() => {}} />
      </LanguageProvider>,
    );
    expect(screen.getByText('Draft notes')).toBeInTheDocument();
  });
});

describe('collectRunningTodos (what the shell chip is built from)', () => {
  const now = Date.now();
  it('finds running timers when called like Array.filter would (regression: index-as-now)', () => {
    const list = [todo({ id: 'a' }), todo({ id: 'b', timer_started_at: null }), todo({ id: 'c' })];
    expect(collectRunningTodos(list, undefined, now).map(t => t.id)).toEqual(['a', 'c']);
  });

  it('idle list yields nothing, so no chip renders', () => {
    expect(collectRunningTodos([todo({ timer_started_at: null }), todo({ id: 'z', timer_ended_at: minutesAgo(1) })], [])).toEqual([]);
  });

  it('adds a still-running timer from yesterday exactly once', () => {
    const today = [todo({ id: 'a' })];
    const prev = [todo({ id: 'a' }), todo({ id: 'night', timer_started_at: minutesAgo(600) })];
    expect(collectRunningTodos(today, prev, now).map(t => t.id)).toEqual(['a', 'night']);
  });
});
