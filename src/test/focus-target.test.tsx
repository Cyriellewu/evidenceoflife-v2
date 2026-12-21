import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_TARGET_MIN,
  chipLabel,
  defaultTargetMin,
  focusGrowth,
  groveStages,
  plannedMinutes,
  stageForPct,
  targetChoices,
} from '@/lib/focusTarget';
import { moveFocusTargetStart, readFocusTarget, resetFocusTargetsForTests, writeFocusTarget } from '@/lib/focusTargetStore';
import { FloatingTimer, FocusTimerOverlay } from '@/components/FocusTimerOverlay';
import { DoodleTree } from '@/components/DoodleTree';
import { LanguageProvider } from '@/hooks/useLanguage';
import { resetTimerLayoutForTests } from '@/lib/timerLayout';
import type { Todo } from '@/hooks/useTodos';

// Learned from Forest: say about how long before you start, watch the tree grow
// toward it, keep whatever grew. Ending early or running over is never punished.

const MIN = 60;

describe('growth toward the target', () => {
  it('maps elapsed ÷ target to a stage; complete only at the target', () => {
    expect(focusGrowth(0, 25).stage).toBe(0);
    expect(focusGrowth(6 * MIN, 25).stage).toBe(0); // 24%
    expect(focusGrowth(7 * MIN, 25).stage).toBe(1); // 28%
    expect(focusGrowth(15 * MIN, 25).stage).toBe(2); // 60%
    expect(focusGrowth(24 * MIN, 25)).toMatchObject({ stage: 2, reached: false });
    expect(focusGrowth(25 * MIN, 25)).toMatchObject({ stage: 3, reached: true, pct: 100, overSec: 0 });
  });

  it('a different target changes the pace: 15 min of 15 is a full tree, 15 of 60 a sprout', () => {
    expect(focusGrowth(15 * MIN, 15).stage).toBe(3);
    expect(focusGrowth(15 * MIN, 60).stage).toBe(1);
  });

  it('overtime is fine: counts the minutes past, and adds a small sprout after half as long again', () => {
    const g = focusGrowth(37 * MIN, 25);
    expect(g).toMatchObject({ stage: 3, reached: true, pct: 100, overSec: 12 * MIN, bonus: false });
    expect(focusGrowth(38 * MIN, 25).bonus).toBe(true); // 13 ≥ 12.5
  });

  it('an open timer grows on the 25-minute rhythm and is never "reached" or "over"', () => {
    expect(focusGrowth(10 * MIN, null)).toMatchObject({ stage: 1, reached: false, overSec: 0, bonus: false });
    expect(focusGrowth(90 * MIN, null)).toMatchObject({ stage: 3, reached: false, overSec: 0 });
  });

  it('stage thresholds', () => {
    expect([0, 24.9, 25, 59.9, 60, 99.9, 100].map(stageForPct)).toEqual([0, 0, 1, 1, 2, 2, 3]);
  });
});

describe('default target and chips', () => {
  const plan = (startH: number, startM: number, endH: number, endM: number) => ({
    plan_started_at: new Date(2026, 5, 10, startH, startM).toISOString(),
    plan_ended_at: new Date(2026, 5, 10, endH, endM).toISOString(),
  });

  it("defaults to the task's planned length, rounded to 5 min, else 25", () => {
    expect(defaultTargetMin(plan(9, 0, 9, 40))).toBe(40);
    expect(defaultTargetMin(plan(9, 0, 9, 32))).toBe(30);
    expect(defaultTargetMin({})).toBe(DEFAULT_TARGET_MIN);
    // Too short or a whole-day block is not a focus length.
    expect(plannedMinutes(plan(9, 0, 9, 2))).toBeNull();
    expect(plannedMinutes(plan(8, 0, 17, 0))).toBeNull();
  });

  it('offers 15 / 25 / 45 / 1h, plus the planned length when it is another one', () => {
    expect(targetChoices({})).toEqual([15, 25, 45, 60]);
    expect(targetChoices(plan(9, 0, 9, 30))).toEqual([15, 25, 30, 45, 60]);
    expect(targetChoices(plan(9, 0, 9, 45))).toEqual([15, 25, 45, 60]);
    expect([15, 60, 90].map(m => chipLabel(m))).toEqual(['15m', '1h', '90m']);
  });
});

describe("the day's grove", () => {
  const at = (h: number, m = 0) => new Date(2026, 5, 10, h, m).getTime();
  it('one tree per finished stretch; overlapping task + moment spans count once; under a minute is left out', () => {
    expect(groveStages([
      { start: at(9), end: at(9, 30) },
      { start: at(9, 5), end: at(9, 30) }, // the saved session moment of the same stretch
      { start: at(11), end: at(11, 10) },
      { start: at(12), end: at(12) + 30_000 },
    ])).toEqual([3, 1]);
    expect(groveStages([])).toEqual([]);
  });
});

describe('target store', () => {
  beforeEach(() => resetFocusTargetsForTests());
  it('belongs to one session: a new start reads as not chosen; a corrected start carries it', () => {
    const s1 = new Date(2026, 5, 10, 14, 0).toISOString();
    expect(readFocusTarget('t1', s1)).toBeUndefined();
    writeFocusTarget('t1', s1, 45);
    expect(readFocusTarget('t1', s1)).toBe(45);
    expect(readFocusTarget('t1', new Date(2026, 5, 10, 16, 0).toISOString())).toBeUndefined();
    const s0 = new Date(2026, 5, 10, 13, 45).toISOString();
    moveFocusTargetStart('t1', s1, s0);
    expect(readFocusTarget('t1', s0)).toBe(45);
    writeFocusTarget('t1', s0, null);
    expect(readFocusTarget('t1', s0)).toBeNull(); // open
  });
});

describe('DoodleTree bonus sprout', () => {
  it('adds a small sprout without changing the stage', () => {
    const { container: plain } = render(<DoodleTree stage={3} color="red" />);
    const before = plain.querySelectorAll('path').length;
    cleanup();
    render(<DoodleTree stage={3} color="red" bonus />);
    const svg = screen.getByTestId('doodle-tree');
    expect(svg).toHaveAttribute('data-stage', '3');
    expect(svg).toHaveAttribute('data-bonus', 'true');
    expect(svg.querySelectorAll('path').length).toBe(before + 3);
  });
});

// ── In the timer ──

const NOW = new Date(2026, 5, 10, 15, 0, 0);
let seq = 0;
const makeTodo = (minutesAgo: number, over: Partial<Todo> = {}) => ({
  id: `ft-${++seq}`,
  title: 'Draft project notes',
  tags: [],
  progress: 0,
  timer_started_at: new Date(NOW.getTime() - minutesAgo * 60_000).toISOString(),
  timer_ended_at: null,
  timer_seconds: 0,
  plan_started_at: null,
  plan_ended_at: null,
  ...over,
}) as unknown as Todo;

const click = (el: HTMLElement) => act(() => { fireEvent.click(el); });

function renderSheet(todo: Todo, initialStep: 'running' | 'finish' = 'running') {
  return render(
    <LanguageProvider>
      <FocusTimerOverlay
        todo={todo}
        layout="b"
        initialStep={initialStep}
        onMinimize={() => {}}
        onComplete={() => {}}
        onSaveAndContinue={() => {}}
        onFinishAt={() => {}}
        onCancel={() => {}}
      />
    </LanguageProvider>,
  );
}

describe('the sheet and the pill', () => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  beforeEach(() => {
    localStorage.setItem('app-language', 'en');
    resetTimerLayoutForTests();
    resetFocusTargetsForTests();
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    window.history.replaceState(null, '', '/');
  });

  it('the ring and tree fill toward the target chosen on the pill', () => {
    const todo = makeTodo(15);
    renderSheet(todo);
    expect(screen.getByTestId('focus-ring-progress')).toHaveAttribute('data-progress', '60');
    cleanup();
    writeFocusTarget(todo.id, todo.timer_started_at, 15);
    renderSheet(todo);
    expect(screen.getByTestId('focus-ring-progress')).toHaveAttribute('data-progress', '100');
    expect(screen.getByTestId('doodle-tree')).toHaveAttribute('data-stage', '3');
  });

  it('defaults to the planned length of the task', () => {
    renderSheet(makeTodo(20, {
      plan_started_at: new Date(2026, 5, 10, 14, 0).toISOString(),
      plan_ended_at: new Date(2026, 5, 10, 14, 40).toISOString(),
    }));
    expect(screen.getByTestId('focus-ring-progress')).toHaveAttribute('data-progress', '50');
  });

  it('the card carries no target words; finishing early has no growth sentence, and Keep going returns', () => {
    renderSheet(makeTodo(18));
    expect(screen.queryByTestId('focus-target-line')).toBeNull();
    expect(screen.queryByText(/about 25m|focused/)).toBeNull();
    cleanup();
    renderSheet(makeTodo(18), 'finish');
    expect(screen.queryByTestId('focus-finish-growth')).toBeNull();
    expect(screen.queryByText(/sapling/)).toBeNull();
    click(screen.getByRole('button', { name: 'Keep going' }));
    expect(screen.getByTestId('focus-panel')).toHaveAttribute('data-step', 'running');
  });

  it('the pill asks "About how long?" only in the first half minute, and one tap sets it', () => {
    const fresh = makeTodo(0);
    const { unmount } = render(
      <LanguageProvider>
        <FloatingTimer todo={fresh} isPaused={false} onClick={() => {}} onFinish={() => {}} />
      </LanguageProvider>,
    );
    expect(screen.getByTestId('focus-start-strip')).toHaveTextContent('About how long?');
    click(screen.getByRole('button', { name: 'About 45 minutes' }));
    expect(readFocusTarget(fresh.id, fresh.timer_started_at)).toBe(45);
    expect(screen.queryByTestId('focus-start-strip')).toBeNull();
    unmount();

    render(
      <LanguageProvider>
        <FloatingTimer todo={makeTodo(2)} isPaused={false} onClick={() => {}} onFinish={() => {}} />
      </LanguageProvider>,
    );
    expect(screen.queryByTestId('focus-start-strip')).toBeNull();
  });

  it('reaching the target buzzes once, gently', () => {
    const vibrate = vi.fn();
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });
    const todo = makeTodo(24);
    render(
      <LanguageProvider>
        <FloatingTimer todo={todo} isPaused={false} onClick={() => {}} onFinish={() => {}} />
      </LanguageProvider>,
    );
    expect(vibrate).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(61_000); });
    expect(vibrate).toHaveBeenCalledTimes(1);
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(vibrate).toHaveBeenCalledTimes(1);
  });
});
