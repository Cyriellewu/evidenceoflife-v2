import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FocusTimerOverlay, type PauseState } from '@/components/FocusTimerOverlay';
import { LanguageProvider } from '@/hooks/useLanguage';
import { useFocusTimer } from '@/hooks/useFocusTimer';
import { AUTO_STOP_TIMER_HOURS, planStop, resolveEditedStart, type PlanStopTodo } from '@/lib/focusTimer';
import { resetTimerLayoutForTests, type TimerLayout } from '@/lib/timerLayout';
import type { Todo } from '@/hooks/useTodos';

// The owner: "Sometimes I forget to start the timer. I only started it at 4,
// but I really began at 2, and there is no way to fix it myself." The start of
// a running session can be moved, while running and on "What did you do?".

const NOW = new Date(2026, 5, 10, 16, 0, 0);
const START = new Date(2026, 5, 10, 15, 30, 0);
const at = (h: number, m = 0, day = 10) => new Date(2026, 5, day, h, m, 0);

describe('resolveEditedStart', () => {
  const base = { originalStartMs: START.getTime(), now: NOW.getTime(), pausedMs: 0 };

  it('takes a time earlier today', () => {
    expect(resolveEditedStart({ ...base, hm: '14:00' })).toEqual({ ok: true, startMs: at(14).getTime() });
  });

  it('may also move the start later, as long as work is left', () => {
    expect(resolveEditedStart({ ...base, hm: '15:45' })).toEqual({ ok: true, startMs: at(15, 45).getTime() });
  });

  it('a time after now is not today: it would be yesterday, before the day began', () => {
    const r = resolveEditedStart({ ...base, hm: '17:00' });
    expect(r.ok).toBe(false);
  });

  it(`is never more than ${AUTO_STOP_TIMER_HOURS} h back (the forgotten-timer cap)`, () => {
    const r = resolveEditedStart({ ...base, hm: '07:00' });
    expect(r).toMatchObject({ ok: false, reason: 'too-early' });
    expect(resolveEditedStart({ ...base, hm: '08:30' }).ok).toBe(true);
  });

  it('never before the day the session started', () => {
    const late = { originalStartMs: at(0, 30).getTime(), now: at(2).getTime(), pausedMs: 0 };
    expect(resolveEditedStart({ ...late, hm: '23:30' })).toMatchObject({ ok: false, reason: 'too-early' });
    expect(resolveEditedStart({ ...late, hm: '00:05' }).ok).toBe(true);
  });

  it('keeps room for the paused time and the chosen end', () => {
    expect(resolveEditedStart({ ...base, hm: '15:55', pausedMs: 10 * 60_000 })).toMatchObject({ ok: false, reason: 'after-end' });
    expect(resolveEditedStart({ ...base, hm: '15:00', endMs: at(14, 30).getTime() })).toMatchObject({ ok: false, reason: 'after-end' });
  });

  it('rejects text that is not a time', () => {
    expect(resolveEditedStart({ ...base, hm: '' })).toMatchObject({ ok: false, reason: 'invalid' });
    expect(resolveEditedStart({ ...base, hm: '25:00' })).toMatchObject({ ok: false, reason: 'invalid' });
  });
});

describe('planStop with a corrected start', () => {
  const iso = (d: Date) => d.toISOString();
  const todo = (over: Partial<PlanStopTodo> = {}): PlanStopTodo => ({
    id: 't1',
    title: 'Write report',
    tags: [],
    progress: 0,
    parent_due_id: null,
    plan_started_at: null,
    plan_ended_at: null,
    timer_started_at: iso(at(16)),
    timer_ended_at: null,
    timer_seconds: 0,
    ...over,
  });

  it('the timeline block starts at the corrected time', () => {
    const r = planStop({
      kind: 'finish_at', todo: todo(), workingSec: 2 * 3600, completed: true,
      endedAtISO: iso(at(16)), viewedDate: '2026-06-10', startedAtISO: iso(at(14)),
    });
    expect(r.todoPatch.timer_started_at).toBe(iso(at(14)));
    expect(r.todoPatch.timer_ended_at).toBe(iso(at(16)));
  });

  it('the session moment starts at the corrected time', () => {
    const r = planStop({
      kind: 'finish_at', todo: todo(), workingSec: 2 * 3600, completed: false, progress: 40,
      endedAtISO: iso(at(16)), viewedDate: '2026-06-10', startedAtISO: iso(at(14)),
    });
    expect(r.momentDraft?.timer_started_at).toBe(iso(at(14)));
    expect(r.momentDraft?.timer_seconds).toBe(7200);
  });

  it('a corrected start wins over a same-day plan slot', () => {
    const r = planStop({
      kind: 'finish_at',
      todo: todo({ timer_started_at: iso(at(15)), plan_started_at: iso(at(9)), plan_ended_at: iso(at(10)) }),
      workingSec: 2 * 3600, completed: true,
      endedAtISO: iso(at(16)), viewedDate: '2026-06-10', startedAtISO: iso(at(14)),
    });
    expect(r.todoPatch.timer_started_at).toBe(iso(at(14)));
  });
});

describe('useFocusTimer.stop with a corrected start', () => {
  it('logs the session moment from the corrected start; the guard still uses the saved start', async () => {
    const day = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const viewedDate = `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
    const savedStart = new Date(Date.now() - 600_000).toISOString();
    const corrected = new Date(Date.now() - 3600_000).toISOString();
    const addMoment = vi.fn(async (_draft: Record<string, unknown>) => ({ id: 'm1' }));
    const stopTimerGuarded = vi.fn(async (_id: string, _snapStart: string, _patch: unknown) => 'applied' as const);
    const { result } = renderHook(() => useFocusTimer({
      viewedDate, isDemo: true, userId: null, updateTodo: vi.fn(async () => true), stopTimerGuarded, addMoment,
    }));
    await act(async () => {
      await result.current.stop('finish_at', {
        id: 't1', title: 'Write report', timer_started_at: savedStart, timer_ended_at: null, timer_seconds: 0,
      }, { workingSec: 3600, progress: 30, completed: false, startedAtISO: corrected });
    });
    expect(stopTimerGuarded.mock.calls[0][1]).toBe(savedStart);
    expect(addMoment.mock.calls[0][0]).toMatchObject({ timer_started_at: corrected, timer_seconds: 3600 });
  });
});

// ── The overlay ──

const makeTodo = (over: Partial<Todo> = {}) => ({
  id: 'edit-start-1',
  title: 'Draft project notes',
  tags: [],
  progress: 0,
  timer_started_at: START.toISOString(),
  timer_ended_at: null,
  timer_seconds: 0,
  plan_ended_at: null,
  ...over,
}) as unknown as Todo;

function setup(opts: { layout?: TimerLayout; initialStep?: 'running' | 'finish'; pauseState?: PauseState; withStartEdit?: boolean } = {}) {
  const fns = {
    onMinimize: vi.fn(),
    onComplete: vi.fn(),
    onSaveAndContinue: vi.fn(),
    onFinishAt: vi.fn(),
    onCancel: vi.fn(),
    onUpdateStartTime: vi.fn(async () => {}),
  };
  const { onUpdateStartTime, ...rest } = fns;
  render(
    <LanguageProvider>
      <FocusTimerOverlay
        todo={makeTodo()}
        {...rest}
        {...(opts.withStartEdit === false ? {} : { onUpdateStartTime })}
        layout={opts.layout ?? 'b'}
        initialStep={opts.initialStep}
        pauseState={opts.pauseState}
      />
    </LanguageProvider>,
  );
  return fns;
}

const click = (el: HTMLElement) => act(() => { fireEvent.click(el); });
const setStart = (value: string) => {
  const input = screen.getByLabelText('Start time') as HTMLInputElement;
  act(() => { fireEvent.change(input, { target: { value } }); });
};

vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
const realWidth = window.innerWidth;
const setWidth = (w: number) => Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: w });

beforeEach(() => {
  localStorage.setItem('app-language', 'en');
  resetTimerLayoutForTests();
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  setWidth(realWidth);
});

describe('editing the start while the timer runs', () => {
  it('shows a quiet "Started 15:30" line under the title', () => {
    setup();
    expect(screen.getByTestId('focus-start-line')).toHaveTextContent('Started 15:30');
  });

  it('setting an earlier start updates the clock and the ring at once and saves it', async () => {
    const { onUpdateStartTime } = setup();
    expect(screen.getByTestId('focus-clock')).toHaveTextContent('30:00');
    click(screen.getByTestId('focus-start-line'));
    setStart('14:00');
    click(screen.getByRole('button', { name: 'Set' }));
    expect(onUpdateStartTime).toHaveBeenCalledWith(at(14).toISOString());
    expect(screen.getByTestId('focus-clock')).toHaveTextContent('2:00:00');
    expect(screen.getAllByTestId('focus-ring-progress')[0].getAttribute('data-progress')).toBe('100');
    expect(screen.getByTestId('focus-start-line')).toHaveTextContent('Started 14:00');
  });

  it('paused time stays out of the elapsed time', () => {
    setup({ pauseState: { pausedAt: null, totalPausedMs: 10 * 60_000 } });
    expect(screen.getByTestId('focus-clock')).toHaveTextContent('20:00');
    click(screen.getByTestId('focus-start-line'));
    setStart('14:00');
    click(screen.getByRole('button', { name: 'Set' }));
    expect(screen.getByTestId('focus-clock')).toHaveTextContent('1:50:00');
  });

  it('a start too far back is refused with a reason, nothing saved', () => {
    const { onUpdateStartTime } = setup();
    click(screen.getByTestId('focus-start-line'));
    setStart('06:00');
    click(screen.getByRole('button', { name: 'Set' }));
    expect(onUpdateStartTime).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('Earliest start is 08:01');
    expect(screen.getByTestId('focus-clock')).toHaveTextContent('30:00');
  });

  it('Escape closes the editor without a change', () => {
    const { onUpdateStartTime } = setup();
    click(screen.getByTestId('focus-start-line'));
    act(() => { fireEvent.keyDown(screen.getByLabelText('Start time'), { key: 'Escape' }); });
    expect(onUpdateStartTime).not.toHaveBeenCalled();
    expect(screen.getByTestId('focus-start-line')).toBeInTheDocument();
  });

  it('the phone journal page has the same start line', () => {
    setWidth(390);
    const { onUpdateStartTime } = setup({ layout: 'a' });
    expect(screen.getByTestId('focus-panel').getAttribute('data-layout')).toBe('journal');
    click(screen.getByTestId('focus-start-line'));
    setStart('14:00');
    click(screen.getByRole('button', { name: 'Set' }));
    expect(onUpdateStartTime).toHaveBeenCalledWith(at(14).toISOString());
    expect(screen.getByTestId('focus-clock')).toHaveTextContent('2:00:00');
  });

  it('without a way to save the start there is no start line', () => {
    setup({ withStartEdit: false });
    expect(screen.queryByTestId('focus-start-line')).toBeNull();
  });
});

describe('editing the start on "What did you do?"', () => {
  it('shows start next to end and saves the session from the corrected start', () => {
    const { onFinishAt, onSaveAndContinue, onComplete, onUpdateStartTime } = setup({ initialStep: 'finish' });
    click(screen.getByTestId('focus-start-change'));
    setStart('14:00');
    expect(screen.getByTestId('focus-finish-step')).toHaveTextContent('2h');
    click(screen.getByRole('button', { name: 'Save' }));
    expect(onSaveAndContinue).not.toHaveBeenCalled();
    expect(onComplete).not.toHaveBeenCalled();
    // Not written ahead of the save: the stop itself carries the start.
    expect(onUpdateStartTime).not.toHaveBeenCalled();
    expect(onFinishAt).toHaveBeenCalledTimes(1);
    const [elapsed, , completed, endedAtISO, note, startedAtISO] = onFinishAt.mock.calls[0];
    expect(elapsed).toBe(2 * 3600);
    expect(completed).toBe(false);
    expect(new Date(endedAtISO).getTime()).toBe(NOW.getTime());
    expect(note).toBeUndefined();
    expect(startedAtISO).toBe(at(14).toISOString());
  });

  it('start and an edited end together', () => {
    const { onFinishAt } = setup({ initialStep: 'finish' });
    click(screen.getByTestId('focus-start-change'));
    setStart('13:00');
    click(screen.getByRole('button', { name: /Ends now/ }));
    act(() => { fireEvent.change(screen.getByLabelText('End time'), { target: { value: '15:00' } }); });
    click(screen.getByRole('button', { name: 'Save' }));
    const [elapsed, , , endedAtISO, , startedAtISO] = onFinishAt.mock.calls[0];
    expect(elapsed).toBe(2 * 3600);
    expect(new Date(endedAtISO).getTime()).toBe(at(15).getTime());
    expect(startedAtISO).toBe(at(13).toISOString());
  });

  it('a start after the end blocks Save', () => {
    const { onFinishAt } = setup({ initialStep: 'finish' });
    click(screen.getByRole('button', { name: /Ends now/ }));
    act(() => { fireEvent.change(screen.getByLabelText('End time'), { target: { value: '15:40' } }); });
    click(screen.getByTestId('focus-start-change'));
    setStart('15:50');
    expect(screen.getByRole('alert')).toHaveTextContent('Start must be before the end');
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    expect(onFinishAt).not.toHaveBeenCalled();
  });

  it('Keep going after a start edit keeps the corrected start', () => {
    const { onUpdateStartTime } = setup({ initialStep: 'finish' });
    click(screen.getByTestId('focus-start-change'));
    setStart('14:00');
    click(screen.getByRole('button', { name: 'Keep going' }));
    expect(onUpdateStartTime).toHaveBeenCalledWith(at(14).toISOString());
    expect(screen.getByTestId('focus-clock')).toHaveTextContent('2:00:00');
  });
});
