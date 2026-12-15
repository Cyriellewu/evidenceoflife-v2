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
import { collectRunningSteps, collectRunningTodos } from '@/lib/focusTimer';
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

  it('keeps stage · % on one row inside the ring and task progress below it', () => {
    renderOverlay(todo({ timer_started_at: minutesAgo(15), progress: 65 } as Partial<Todo>));
    const caption = screen.getByTestId('focus-ring-caption');
    expect(caption.className).toContain('whitespace-nowrap');
    expect(caption).toHaveTextContent(/Tree\s*·\s*60%/);
    const taskRow = screen.getByTitle('Task progress').parentElement!;
    expect(screen.getByTestId('focus-ring').contains(taskRow)).toBe(false);
    expect(taskRow).toHaveTextContent(/Task 65%/);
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

describe('collectRunningSteps (shell capsule for sub-step timers)', () => {
  const now = Date.now();
  const step = (over: Record<string, unknown> = {}) =>
    ({ id: 's1', title: 'Wire up API', is_completed: false, sort_order: 0, parent_due_id: 'p1', timer_started_at: new Date(now - 2 * 60_000).toISOString(), timer_seconds: 60, ...over }) as never;

  it('lists a running step once, labelled by its parent, with banked seconds folded into the clock', () => {
    const out = collectRunningSteps({ p1: [step(), step({ id: 's2', timer_started_at: null })] }, [todo({ id: 'p1', title: 'integration' })], now);
    expect(out.map(r => r.step.id)).toEqual(['s1']);
    expect(out[0].parentTitle).toBe('integration');
    const elapsed = (now - new Date(out[0].todo.timer_started_at as string).getTime()) / 1000;
    expect(Math.round(elapsed)).toBe(180);
  });

  it('skips steps of a completed parent', () => {
    expect(collectRunningSteps({ p1: [step()] }, [todo({ id: 'p1', is_completed: true })], now)).toEqual([]);
  });
});

describe('phone focus overlay layout', () => {
  it('has no "tap outside" hint, no status line and no decorative background circle', () => {
    const { container } = renderOverlay(todo());
    expect(screen.queryByText(/Tap outside to minimize/i)).toBeNull();
    expect(screen.queryByText(/轻触空白处/)).toBeNull();
    expect(screen.queryByText(/^(Focusing|Continuing)/i)).toBeNull();
    expect(container.querySelector('.opacity-35')).toBeNull();
    expect(container.querySelector('.top-\\[54\\%\\]')).toBeNull();
  });

  it('the corner minimize button calls onMinimize', () => {
    const onMinimize = vi.fn();
    render(
      <LanguageProvider>
        <FocusTimerOverlay todo={todo()} onMinimize={onMinimize} onComplete={() => {}} onSaveAndContinue={() => {}} onCancel={() => {}} />
      </LanguageProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Minimize' }));
    expect(onMinimize).toHaveBeenCalledTimes(1);
  });

  it('cancel is an icon-only button with an aria-label', () => {
    renderOverlay(todo());
    const cancel = screen.getByRole('button', { name: 'Cancel' });
    expect(cancel.textContent).toBe('');
    expect(cancel.className).toContain('rounded-full');
  });

  it('the ring is 208px on phone and 224px from sm up, with tree, clock and caption inside', () => {
    renderOverlay(todo());
    const ring = screen.getByTestId('focus-ring');
    expect(ring.className).toContain('h-[208px]');
    expect(ring.className).toContain('w-[208px]');
    expect(ring.className).toContain('sm:h-[224px]');
    expect(ring.contains(screen.getByTestId('doodle-tree'))).toBe(true);
    expect(ring.contains(screen.getByTestId('focus-ring-caption'))).toBe(true);
    expect(ring.textContent).toMatch(/\d\d:\d\d:\d\d/);
  });

  it('the tag chip sits in the top corner row with the minimize button', () => {
    renderOverlay(todo({ tags: ['work'] } as Partial<Todo>));
    const chip = screen.getByText('work');
    const minimize = screen.getByRole('button', { name: 'Minimize' });
    expect(chip.closest('div')).toBe(minimize.closest('div'));
  });
});
