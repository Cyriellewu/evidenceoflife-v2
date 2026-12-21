import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FocusTimerOverlay, type PauseState } from '@/components/FocusTimerOverlay';
import { LanguageProvider } from '@/hooks/useLanguage';
import { useFocusTimer } from '@/hooks/useFocusTimer';
import { AUTO_STOP_TIMER_HOURS, planStop, resolveEditedStart, shiftEditedStart, type PlanStopTodo } from '@/lib/focusTimer';
import { resetTimerLayoutForTests, type TimerLayout } from '@/lib/timerLayout';
import type { Todo } from '@/hooks/useTodos';

// The owner: "Sometimes I forget to start the timer. I only started it at 4,
// but I really began at 2, and there is no way to fix it myself." The start of
// a running session can be moved, while running and on "What did you do?".
// One tap on "Started 15:30" opens small chips (−1 h, −15, −5, +5 min), not a
// time form (owner, 2026-12-20: the time picker was still hard to use).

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
const chip = (name: string) => screen.getByRole('button', { name });
const EARLIER_1H = 'Start 60 min earlier';
const EARLIER_15 = 'Start 15 min earlier';
const EARLIER_5 = 'Start 5 min earlier';
const LATER_5 = 'Start 5 min later';
/** 15:30 → 14:00 with the chips: −1 h, −15, −15. */
const toTwoPm = () => { click(chip(EARLIER_1H)); click(chip(EARLIER_15)); click(chip(EARLIER_15)); };
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });

vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
const realWidth = window.innerWidth;
const setWidth = (w: number) => Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: w });

beforeEach(() => {
  localStorage.setItem('app-language', 'en');
  resetTimerLayoutForTests();
  window.history.replaceState(null, '', '/');
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  setWidth(realWidth);
});

describe('shiftEditedStart', () => {
  const base = { originalStartMs: START.getTime(), now: NOW.getTime(), pausedMs: 0 };

  it('moves the start by whole minutes', () => {
    expect(shiftEditedStart({ ...base, startMs: START.getTime() + 30_000, deltaMin: -15 })).toEqual({ ok: true, startMs: at(15, 15).getTime() });
    expect(shiftEditedStart({ ...base, startMs: START.getTime(), deltaMin: 5 })).toEqual({ ok: true, startMs: at(15, 35).getTime() });
  });

  it('has the same bounds as a typed start', () => {
    expect(shiftEditedStart({ ...base, startMs: at(8, 30).getTime(), deltaMin: -60 })).toMatchObject({ ok: false, reason: 'too-early' });
    expect(shiftEditedStart({ ...base, startMs: at(15, 55).getTime(), deltaMin: 5 })).toMatchObject({ ok: false, reason: 'after-end' });
    expect(shiftEditedStart({ ...base, startMs: START.getTime(), deltaMin: 5, endMs: at(15, 35).getTime() })).toMatchObject({ ok: false, reason: 'after-end' });
  });
});

describe('editing the start while the timer runs', () => {
  it('shows the start quietly under the clock, inside the ring ("from 15:30")', () => {
    setup();
    expect(screen.getByTestId('focus-ring')).toContainElement(screen.getByTestId('focus-start-line'));
    expect(screen.getByTestId('focus-start-line')).toHaveTextContent('from 15:30');
    // No form until it is tapped.
    expect(screen.queryByTestId('focus-start-chips')).toBeNull();
    expect(screen.queryByLabelText('Start time')).toBeNull();
  });

  it('one tap opens the chips; each moves the clock and the ring at once and is saved', async () => {
    const { onUpdateStartTime } = setup();
    expect(screen.getByTestId('focus-clock')).toHaveTextContent('30:00');
    click(screen.getByTestId('focus-start-line'));
    expect(screen.getByTestId('focus-start-chips')).toBeInTheDocument();
    click(chip(EARLIER_15));
    expect(screen.getByTestId('focus-clock')).toHaveTextContent('45:00');
    expect(screen.getByTestId('focus-start-line')).toHaveTextContent('from 15:15');
    click(chip(EARLIER_15));
    click(chip(EARLIER_1H));
    expect(screen.getByTestId('focus-clock')).toHaveTextContent('2:00:00');
    expect(screen.getAllByTestId('focus-ring-progress')[0].getAttribute('data-progress')).toBe('100');
    expect(screen.getByTestId('focus-start-line')).toHaveTextContent('from 14:00');
    await flush();
    // Saved one after another: the last write is the start shown.
    expect(onUpdateStartTime).toHaveBeenLastCalledWith(at(14).toISOString());
    click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByTestId('focus-start-chips')).toBeNull();
  });

  it('paused time stays out of the elapsed time', () => {
    setup({ pauseState: { pausedAt: null, totalPausedMs: 10 * 60_000 } });
    expect(screen.getByTestId('focus-clock')).toHaveTextContent('20:00');
    click(screen.getByTestId('focus-start-line'));
    toTwoPm();
    expect(screen.getByTestId('focus-clock')).toHaveTextContent('1:50:00');
  });

  it('a chip that would go too far back is disabled, nothing saved for it', async () => {
    const { onUpdateStartTime } = setup();
    click(screen.getByTestId('focus-start-line'));
    for (let i = 0; i < 7; i++) click(chip(EARLIER_1H));
    expect(screen.getByTestId('focus-start-line')).toHaveTextContent('from 08:30');
    // 07:30 is past the 8 h cap (earliest 08:01).
    expect(chip(EARLIER_1H)).toBeDisabled();
    expect(chip(EARLIER_15)).toBeEnabled();
    click(chip(EARLIER_1H));
    expect(screen.getByTestId('focus-start-line')).toHaveTextContent('from 08:30');
    await flush();
    expect(onUpdateStartTime).toHaveBeenLastCalledWith(at(8, 30).toISOString());
  });

  it('+5 min is disabled when it would leave no work time', () => {
    setup({ pauseState: { pausedAt: null, totalPausedMs: 26 * 60_000 } });
    click(screen.getByTestId('focus-start-line'));
    expect(chip(EARLIER_5)).toBeEnabled();
    expect(chip(LATER_5)).toBeDisabled();
  });

  it('tapping the start line again closes the chips without a change', () => {
    const { onUpdateStartTime } = setup();
    click(screen.getByTestId('focus-start-line'));
    click(screen.getByTestId('focus-start-line'));
    expect(screen.queryByTestId('focus-start-chips')).toBeNull();
    expect(onUpdateStartTime).not.toHaveBeenCalled();
    expect(screen.getByTestId('focus-start-line')).toHaveTextContent('from 15:30');
  });

  it('the phone sheet has the same start line', async () => {
    setWidth(390);
    const { onUpdateStartTime } = setup();
    expect(screen.getByTestId('focus-panel').getAttribute('data-layout')).toBe('b');
    click(screen.getByTestId('focus-start-line'));
    toTwoPm();
    await flush();
    expect(onUpdateStartTime).toHaveBeenLastCalledWith(at(14).toISOString());
    expect(screen.getByTestId('focus-clock')).toHaveTextContent('2:00:00');
  });

  it('the phone journal page (?timer=page) has the same start line', async () => {
    setWidth(390);
    window.history.replaceState(null, '', '/?timer=page');
    const { onUpdateStartTime } = setup();
    expect(screen.getByTestId('focus-panel').getAttribute('data-layout')).toBe('journal');
    click(screen.getByTestId('focus-start-line'));
    toTwoPm();
    await flush();
    expect(onUpdateStartTime).toHaveBeenLastCalledWith(at(14).toISOString());
    expect(screen.getByTestId('focus-clock')).toHaveTextContent('2:00:00');
  });

  it("an earlier chip's write landing late does not undo the later chip", () => {
    const fns = { onMinimize: vi.fn(), onComplete: vi.fn(), onSaveAndContinue: vi.fn(), onFinishAt: vi.fn(), onCancel: vi.fn(), onUpdateStartTime: vi.fn(async () => {}) };
    const view = (todo: Todo) => (
      <LanguageProvider>
        <FocusTimerOverlay todo={todo} {...fns} layout="b" />
      </LanguageProvider>
    );
    const { rerender } = render(view(makeTodo()));
    click(screen.getByTestId('focus-start-line'));
    click(chip(EARLIER_15));
    click(chip(EARLIER_15));
    expect(screen.getByTestId('focus-start-line')).toHaveTextContent('from 15:00');
    // The first write (15:15) reaches the task before the second.
    rerender(view(makeTodo({ timer_started_at: at(15, 15).toISOString() })));
    expect(screen.getByTestId('focus-start-line')).toHaveTextContent('from 15:00');
    // A start nobody here wrote (restarted elsewhere) still wins.
    rerender(view(makeTodo({ timer_started_at: at(15, 50).toISOString() })));
    expect(screen.getByTestId('focus-start-line')).toHaveTextContent('from 15:50');
  });

  it('a start moved while running is the start of the saved session', async () => {
    const { onFinishAt, onComplete, onUpdateStartTime } = setup();
    click(screen.getByTestId('focus-start-line'));
    toTwoPm();
    click(screen.getByTestId('focus-finish'));
    click(screen.getByTestId('focus-save'));
    await flush();
    expect(onUpdateStartTime).toHaveBeenLastCalledWith(at(14).toISOString());
    expect(onComplete).not.toHaveBeenCalled();
    const [elapsed, progress, completed, , , startedAtISO] = onFinishAt.mock.calls[0];
    expect([elapsed, progress, completed]).toEqual([2 * 3600, 100, true]);
    expect(startedAtISO).toBe(at(14).toISOString());
  });

  it('without a way to save the start there is no start line', () => {
    setup({ withStartEdit: false });
    expect(screen.queryByTestId('focus-start-line')).toBeNull();
  });
});

describe('editing the start on the finish screen', () => {
  const typeTime = (label: string, value: string) => act(() => { fireEvent.change(screen.getByLabelText(label), { target: { value } }); });

  it('start is a time field next to the end; the session is saved from the typed start', () => {
    const { onFinishAt, onSaveAndContinue, onComplete, onUpdateStartTime } = setup({ initialStep: 'finish' });
    expect((screen.getByLabelText('Start time') as HTMLInputElement).value).toBe('15:30');
    typeTime('Start time', '14:00');
    expect(screen.getByTestId('focus-finish-duration')).toHaveTextContent('2h');
    click(screen.getByTestId('focus-save'));
    expect(onSaveAndContinue).not.toHaveBeenCalled();
    expect(onComplete).not.toHaveBeenCalled();
    // Not written ahead of the save: the stop itself carries the start.
    expect(onUpdateStartTime).not.toHaveBeenCalled();
    expect(onFinishAt).toHaveBeenCalledTimes(1);
    const [elapsed, , , endedAtISO, note, startedAtISO] = onFinishAt.mock.calls[0];
    expect(elapsed).toBe(2 * 3600);
    expect(new Date(endedAtISO).getTime()).toBe(NOW.getTime());
    expect(note).toBeUndefined();
    expect(startedAtISO).toBe(at(14).toISOString());
  });

  it('start and end together', () => {
    const { onFinishAt } = setup({ initialStep: 'finish' });
    typeTime('Start time', '13:00');
    typeTime('End time', '15:00');
    click(screen.getByTestId('focus-save'));
    const [elapsed, , , endedAtISO, , startedAtISO] = onFinishAt.mock.calls[0];
    expect(elapsed).toBe(2 * 3600);
    expect(new Date(endedAtISO).getTime()).toBe(at(15).getTime());
    expect(startedAtISO).toBe(at(13).toISOString());
  });

  it('a start after the chosen end blocks Save and says why', () => {
    const { onFinishAt, onSaveAndContinue } = setup({ initialStep: 'finish' });
    typeTime('End time', '15:40');
    typeTime('Start time', '15:45');
    expect(screen.getByRole('alert')).toHaveTextContent('Start must be before the end.');
    expect(screen.getByTestId('focus-save')).toBeDisabled();
    typeTime('Start time', '15:35');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByTestId('focus-save')).toBeEnabled();
    click(screen.getByTestId('focus-save'));
    expect(onSaveAndContinue).not.toHaveBeenCalled();
    expect(onFinishAt.mock.calls[0][0]).toBe(5 * 60);
  });

  it('a start past the 8 h cap blocks Save', () => {
    setup({ initialStep: 'finish' });
    typeTime('Start time', '07:00');
    expect(screen.getByRole('alert')).toHaveTextContent(/Start can't be earlier than/);
    expect(screen.getByTestId('focus-save')).toBeDisabled();
  });

  it('Keep going after a start edit keeps the corrected start', async () => {
    const { onUpdateStartTime } = setup({ initialStep: 'finish' });
    typeTime('Start time', '14:00');
    click(screen.getByRole('button', { name: 'Keep going' }));
    await flush();
    expect(onUpdateStartTime).toHaveBeenCalledWith(at(14).toISOString());
    expect(screen.getByTestId('focus-clock')).toHaveTextContent('2:00:00');
  });
});
