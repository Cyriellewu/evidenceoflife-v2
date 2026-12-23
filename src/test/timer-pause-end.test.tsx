import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// A paused timer stops at the moment the break began:
//   1. its live timeline block stops growing there (and grows again after Resume);
//   2. Finish while paused ends the session there, not "now", and the break is
//      subtracted once (it lies after the end, so not at all), never twice.
vi.mock('@/integrations/supabase/client', async () => {
  const { createSupabaseMock } = await import('./helpers/supabaseMock');
  return { supabase: createSupabaseMock().supabase };
});
const { authValue } = vi.hoisted(() => ({ authValue: { user: null, isDemo: true, authReady: true } }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => authValue }));
vi.mock('@/lib/coreLoop', () => ({ trackTimerCompleted: vi.fn() }));

import { FocusTimerOverlay } from '@/components/FocusTimerOverlay';
import { PlanTimelineView } from '@/components/views/PlanTimelineView';
import { PX_PER_MIN } from '@/components/views/planTimeline/planTimelinePrimitives';
import { useFocusTimer } from '@/hooks/useFocusTimer';
import { LanguageProvider } from '@/hooks/useLanguage';
import type { Todo } from '@/hooks/useTodos';
import { pausedMsBefore, workEndMs } from '@/lib/focusTimer';
import { setPauseState } from '@/lib/pauseStore';
import { resetFocusTargetsForTests } from '@/lib/focusTargetStore';
import { resetTimerLayoutForTests } from '@/lib/timerLayout';

const DATE = '2026-06-10';
const at = (hm: string) => new Date(`${DATE}T${hm}:00`);
const START = at('14:00');
const PAUSED_AT = at('14:20');
const NOW = at('15:00');

const todo = (over: Partial<Todo> = {}): Todo => ({
  id: 'p1', title: 'Write report', date: DATE, time_segment: 'anytime', progress: 0, is_completed: false,
  due_date: null, sort_order: 0, created_at: `${DATE}T06:00:00.000Z`,
  timer_started_at: START.toISOString(), timer_ended_at: null, timer_seconds: 0,
  tags: [], plan_started_at: null, plan_ended_at: null, ...over,
});

vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('app-language', 'en');
  resetTimerLayoutForTests();
  resetFocusTargetsForTests();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
  setPauseState('p1', { pausedAt: null, totalPausedMs: 0 });
});

describe('pause helpers', () => {
  it('work ends when the current pause began, else now', () => {
    const s = START.getTime();
    expect(workEndMs({ pausedAt: PAUSED_AT.getTime(), totalPausedMs: 0 }, s, NOW.getTime())).toBe(PAUSED_AT.getTime());
    expect(workEndMs({ pausedAt: null, totalPausedMs: 60_000 }, s, NOW.getTime())).toBe(NOW.getTime());
    // a pause left over from an earlier session does not apply
    expect(workEndMs({ pausedAt: s - 1, totalPausedMs: 0 }, s, NOW.getTime())).toBe(NOW.getTime());
  });

  it('a session ending when the break began subtracts only the finished pauses', () => {
    const pause = { pausedAt: PAUSED_AT.getTime(), totalPausedMs: 5 * 60_000 };
    expect(pausedMsBefore(pause, START.getTime(), PAUSED_AT.getTime())).toBe(5 * 60_000);
    expect(pausedMsBefore(pause, START.getTime(), NOW.getTime())).toBe(45 * 60_000);
  });
});

describe('Finish while paused', () => {
  it('saves the end as the moment the pause began (default end)', async () => {
    setPauseState('p1', { pausedAt: PAUSED_AT.getTime(), totalPausedMs: 0 });
    const updateTodo = vi.fn(async (_id: string, _patch: object) => true);
    const { result } = renderHook(() => useFocusTimer({ viewedDate: DATE, isDemo: true, userId: null, updateTodo, addMoment: vi.fn(async () => ({ id: 'm1' })) }));
    await act(async () => { await result.current.stop('complete', todo(), { workingSec: 20 * 60, progress: 100 }); });
    expect(updateTodo.mock.calls[0][1]).toMatchObject({ timer_ended_at: PAUSED_AT.toISOString(), timer_seconds: 20 * 60 });
  });

  it('running (not paused) still ends now; an explicit end still wins', async () => {
    const updateTodo = vi.fn(async (_id: string, _patch: object) => true);
    const { result } = renderHook(() => useFocusTimer({ viewedDate: DATE, isDemo: true, userId: null, updateTodo, addMoment: vi.fn(async () => ({ id: 'm1' })) }));
    await act(async () => { await result.current.stop('complete', todo(), { workingSec: 3600, progress: 100 }); });
    expect(updateTodo.mock.calls[0][1]).toMatchObject({ timer_ended_at: NOW.toISOString() });
    setPauseState('p1', { pausedAt: PAUSED_AT.getTime(), totalPausedMs: 0 });
    const explicit = at('14:10').toISOString();
    await act(async () => { await result.current.stop('finish_at', todo(), { workingSec: 600, completed: true, endedAtISO: explicit }); });
    expect(updateTodo.mock.calls[1][1]).toMatchObject({ timer_ended_at: explicit });
  });

  function renderFinish() {
    const fns = { onMinimize: vi.fn(), onComplete: vi.fn(), onSaveAndContinue: vi.fn(), onFinishAt: vi.fn(), onCancel: vi.fn(), onUpdateStartTime: vi.fn() };
    render(
      <LanguageProvider>
        <FocusTimerOverlay
          todo={todo()}
          pauseState={{ pausedAt: PAUSED_AT.getTime(), totalPausedMs: 0 }}
          {...fns}
          layout="b"
          initialStep="finish"
        />
      </LanguageProvider>,
    );
    return fns;
  }

  it('the finish screen shows the pause start as the end, with the worked time', () => {
    renderFinish();
    expect((screen.getByLabelText('Start time') as HTMLInputElement).value).toBe('14:00');
    expect((screen.getByLabelText('End time') as HTMLInputElement).value).toBe('14:20');
    expect(screen.getByTestId('focus-finish-duration')).toHaveTextContent('20m');
  });

  it('a corrected start ends at the pause start and does not subtract the break twice', () => {
    const { onFinishAt } = renderFinish();
    act(() => { fireEvent.change(screen.getByLabelText('Start time'), { target: { value: '13:50' } }); });
    act(() => { fireEvent.click(screen.getByTestId('focus-save')); });
    expect(onFinishAt).toHaveBeenCalledTimes(1);
    const [sec, , , endISO] = onFinishAt.mock.calls[0];
    expect(endISO).toBe(PAUSED_AT.toISOString());
    expect(sec).toBe(30 * 60);
  });

  it('an end typed before the break counts the work up to it', () => {
    const { onFinishAt } = renderFinish();
    act(() => { fireEvent.change(screen.getByLabelText('End time'), { target: { value: '14:10' } }); });
    expect(screen.getByTestId('focus-finish-duration')).toHaveTextContent('10m');
    act(() => { fireEvent.click(screen.getByTestId('focus-save')); });
    const [sec, , , endISO] = onFinishAt.mock.calls[0];
    expect(endISO).toBe(at('14:10').toISOString());
    expect(sec).toBe(10 * 60);
  });
});

describe('live timeline block while paused', () => {
  function blockHeight(workEnd: Date) {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
      { x: 0, y: 0, left: 0, top: 0, right: 400, bottom: 4000, width: 400, height: 4000, toJSON: () => ({}) } as DOMRect,
    );
    const { container, unmount } = render(
      <LanguageProvider>
        <PlanTimelineView
          todos={[todo()]}
          moments={[]}
          date={DATE}
          onUpdateTodo={vi.fn()}
          onAddTodo={vi.fn(async () => undefined)}
          onDropTodo={vi.fn()}
          activeTimerIds={new Set(['p1'])}
          getTimerElapsed={() => 20 * 60}
          getTimerWorkEndMs={() => workEnd.getTime()}
        />
      </LanguageProvider>,
    );
    const block = [...container.querySelectorAll<HTMLElement>('div.absolute.overflow-visible')]
      .find(el => el.textContent?.includes('Write report'));
    const h = parseFloat(block?.style.height ?? 'NaN');
    unmount();
    return h;
  }

  it('stops at the moment the pause began, and reaches now again after Resume', () => {
    const paused = blockHeight(PAUSED_AT);
    const running = blockHeight(NOW);
    expect(paused).toBeCloseTo(20 * PX_PER_MIN, 0);
    expect(running).toBeCloseTo(60 * PX_PER_MIN, 0);
  });
});
