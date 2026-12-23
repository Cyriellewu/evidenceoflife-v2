import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FloatingTimer, FocusTimerOverlay } from '@/components/FocusTimerOverlay';
import { LanguageProvider } from '@/hooks/useLanguage';
import { DEFAULT_TIMER_LAYOUT, formatElapsedShort, getTimerLayout, resetTimerLayoutForTests, type TimerLayout } from '@/lib/timerLayout';
import { pickOngoingTaskId } from '@/lib/ongoingTask';
import { focusNoteText, focusSavedText, saveFocusNote } from '@/lib/focusNote';
import { pillReservePx } from '@/lib/timerPillReserve';
import type { Todo } from '@/hooks/useTodos';

// The owner: "I just want a fairly minimal clock … and when it ends, it ends."
// The running card holds the task, a big ring with the time, Pause and Finish.
// Finish shows one progress bar at 100% (= done) and Done: two taps, done by default.

const NOW = new Date(2026, 5, 10, 15, 0, 0);
const START = new Date(2026, 5, 10, 14, 36, 0);
let seq = 0;
const makeTodo = (over: Partial<Todo> = {}) => ({
  id: `core-${++seq}`,
  title: 'Draft project notes',
  tags: [],
  progress: 65,
  timer_started_at: START.toISOString(),
  timer_ended_at: null,
  timer_seconds: 1800,
  plan_ended_at: new Date(2026, 5, 10, 7, 50, 0).toISOString(), // already past
  ...over,
}) as unknown as Todo;

function setup(opts: { todo?: Todo; layout?: TimerLayout; initialStep?: 'running' | 'finish' } = {}) {
  const fns = {
    onMinimize: vi.fn(),
    onComplete: vi.fn(),
    onSaveAndContinue: vi.fn(),
    onFinishAt: vi.fn(),
    onCancel: vi.fn(),
    onUpdateEndTime: vi.fn(),
  };
  const todo = opts.todo ?? makeTodo();
  const view = render(
    <LanguageProvider>
      <FocusTimerOverlay todo={todo} {...fns} {...(opts.layout ? { layout: opts.layout } : {})} initialStep={opts.initialStep} />
    </LanguageProvider>,
  );
  return { ...fns, todo, view };
}

const click = (el: HTMLElement) => act(() => { fireEvent.click(el); });
const button = (name: RegExp | string) => screen.getByRole('button', { name });

vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });

beforeEach(() => {
  localStorage.setItem('app-language', 'en');
  resetTimerLayoutForTests();
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  resetTimerLayoutForTests();
  window.history.replaceState(null, '', '/');
});

const progressSlider = () => screen.getByRole('slider', { name: 'Progress' });
const nudgeDown = (times: number) => { for (let i = 0; i < times; i++) act(() => { fireEvent.keyDown(progressSlider(), { key: 'ArrowLeft' }); }); };

describe('the focus card is a minimal clock', () => {
  it('the running card shows only Minimize, Pause and Finish (plus the start time when it can be saved)', () => {
    setup();
    const names = screen.getAllByRole('button').map(b => b.getAttribute('aria-label') || b.textContent?.trim());
    expect(names).toEqual(['Minimize', 'Pause', 'Finish']);
  });

  it('the ring is the hero: at least 176px', () => {
    setup();
    const ring = screen.getByTestId('focus-ring');
    expect(parseInt(ring.style.width, 10)).toBeGreaterThanOrEqual(176);
    expect(ring).toContainElement(screen.getByTestId('focus-clock'));
  });

  it('finishing is done by default: Finish, Done → completed at 100%', () => {
    const { onSaveAndContinue, onComplete, onFinishAt } = setup();
    let taps = 0;
    click(button('Finish')); taps++;
    expect(progressSlider()).toHaveAttribute('aria-valuenow', '100');
    expect(screen.queryByRole('checkbox')).toBeNull();
    click(button('Done')); taps++;
    expect(taps).toBe(2);
    expect(onComplete).toHaveBeenCalledWith(24 * 60, 100);
    expect(onSaveAndContinue).not.toHaveBeenCalled();
    expect(onFinishAt).not.toHaveBeenCalled();
  });

  it('dragging the bar below 100% keeps the task open: the session is logged with that progress', () => {
    const { onSaveAndContinue, onComplete } = setup();
    click(button('Finish'));
    nudgeDown(8); // 100 → 60 in 5% steps
    expect(screen.getByTestId('focus-progress-value')).toHaveTextContent('60%');
    click(button('Save 60%'));
    expect(onComplete).not.toHaveBeenCalled();
    expect(onSaveAndContinue).toHaveBeenCalledWith(24 * 60, 60);
  });

  it('back up to 100% means done again', () => {
    const { onComplete } = setup();
    click(button('Finish'));
    nudgeDown(2);
    act(() => { fireEvent.keyDown(progressSlider(), { key: 'End' }); });
    click(button('Done'));
    expect(onComplete).toHaveBeenCalledWith(24 * 60, 100);
  });

  it('no pile of text: no note, no "Task is done", no growth sentence, no "focused", no stale numbers', () => {
    setup();
    let text = document.body.textContent ?? '';
    expect(text).not.toMatch(/Seed|Sprout|Ends at|Previously|Task 65%|focused|about \d/);
    expect(text).toContain('Draft project notes');
    expect(screen.getByTestId('focus-clock')).toHaveTextContent('24:00');
    click(button('Finish'));
    text = document.body.textContent ?? '';
    expect(text).not.toMatch(/What did you do|Task is done|sapling|grown/);
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('every control is at least 44px tall and the card respects reduced motion', () => {
    setup();
    for (const b of screen.getAllByRole('button')) expect(b.className).toMatch(/\bh-11\b|\bh-12\b|\bh-14\b/);
    expect(screen.getByTestId('focus-panel').className).toContain('motion-reduce:animate-none');
    click(button('Finish'));
    for (const b of within(screen.getByTestId('focus-finish-step')).getAllByRole('button')) expect(b.className).toMatch(/\bh-11\b|\bh-12\b/);
  });

  it('has no backdrop; a tap outside the card minimises it, a tap inside does not', () => {
    const { onMinimize } = setup();
    expect(screen.queryByTestId('focus-backdrop')).toBeNull();
    act(() => { fireEvent.pointerDown(screen.getByTestId('focus-clock')); });
    expect(onMinimize).not.toHaveBeenCalled();
    act(() => { fireEvent.pointerDown(document.body); });
    expect(onMinimize).toHaveBeenCalledTimes(1);
  });

  it('is the card unless the URL asks for classic, and the URL is read once', () => {
    expect(DEFAULT_TIMER_LAYOUT).toBe('b');
    window.history.replaceState(null, '', '/demo-app?timerLayout=a');
    expect(getTimerLayout()).toBe('b'); // the old ring layout is gone
    resetTimerLayoutForTests();
    window.history.replaceState(null, '', '/demo-app?timerLayout=c');
    expect(getTimerLayout()).toBe('c');
    window.history.replaceState(null, '', '/demo-app?timerLayout=zzz');
    expect(getTimerLayout()).toBe('c');
  });
});

describe('the finish step', () => {
  it('opens straight from the pill (initialStep=finish)', () => {
    setup({ initialStep: 'finish' });
    expect(screen.getByTestId('focus-finish-step')).toBeTruthy();
    expect(button('Done')).toBeTruthy();
  });

  it('Keep going returns to the running timer without saving', () => {
    const fns = setup();
    click(button('Finish'));
    click(button('Keep going'));
    expect(screen.getByRole('button', { name: 'Finish' })).toBeTruthy();
    expect(fns.onSaveAndContinue).not.toHaveBeenCalled();
    expect(fns.onCancel).not.toHaveBeenCalled();
  });

  it("Don't save asks twice before discarding", () => {
    const { onCancel } = setup();
    click(button('Finish'));
    click(button("Don't save"));
    expect(onCancel).not.toHaveBeenCalled();
    click(button('Tap again to discard'));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('an edited end time is what Save logs', () => {
    const { onFinishAt, onSaveAndContinue } = setup();
    click(button('Finish'));
    // The end is a time field on the finish screen itself, no "change" step first.
    fireEvent.change(screen.getByLabelText('End time'), { target: { value: '14:50' } });
    expect(screen.getByTestId('focus-finish-duration')).toHaveTextContent('14m');
    click(button('Done'));
    expect(onSaveAndContinue).not.toHaveBeenCalled();
    const [elapsed, progress, completed, iso] = onFinishAt.mock.calls[0];
    expect(new Date(iso).getTime()).toBe(new Date(2026, 5, 10, 14, 50, 0).getTime());
    expect(elapsed).toBe(14 * 60);
    expect(progress).toBe(100);
    expect(completed).toBe(true);
  });

  it('an end in the future blocks Save instead of saving now', () => {
    const { onFinishAt, onSaveAndContinue } = setup();
    click(button('Finish'));
    fireEvent.change(screen.getByLabelText('End time'), { target: { value: '14:00' } }); // before start: rolls to tomorrow
    expect(screen.getByRole('alert')).toBeTruthy();
    const save = button('Done') as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    click(save);
    expect(onFinishAt).not.toHaveBeenCalled();
    expect(onSaveAndContinue).not.toHaveBeenCalled();
  });

  it('a timer left running since yesterday closes at the suggested end, not now', () => {
    const yStart = new Date(2026, 5, 9, 22, 0, 0);
    const { onFinishAt, onSaveAndContinue } = setup({ todo: makeTodo({ timer_started_at: yStart.toISOString(), plan_ended_at: null }) });
    expect(screen.getByText('Left running since yesterday?')).toBeTruthy();
    click(button('Finish'));
    expect((screen.getByLabelText('End time') as HTMLInputElement).value).toBe('22:25');
    expect(screen.getByTestId('focus-finish-times')).toHaveTextContent('Yesterday');
    nudgeDown(1);
    click(button('Save 95%'));
    expect(onSaveAndContinue).not.toHaveBeenCalled();
    expect(new Date(onFinishAt.mock.calls[0][3]).getTime()).toBe(new Date(2026, 5, 9, 22, 25, 0).getTime());
    expect(onFinishAt.mock.calls[0].slice(1, 3)).toEqual([95, false]);
  });

  it('pausing keeps the same card: Resume replaces Pause and the break is explained', () => {
    const onPauseStateChange = vi.fn();
    render(
      <LanguageProvider>
        <FocusTimerOverlay
          todo={makeTodo()}
          onMinimize={() => {}}
          onComplete={() => {}}
          onSaveAndContinue={() => {}}
          onCancel={() => {}}
          pauseState={{ pausedAt: NOW.getTime() - 3 * 60_000, totalPausedMs: 0 }}
          onPauseStateChange={onPauseStateChange}
        />
      </LanguageProvider>,
    );
    expect(screen.getByText(/On a break · 3m · ends on its own/)).toBeTruthy();
    click(button('Resume'));
    expect(onPauseStateChange).toHaveBeenCalledTimes(1);
    expect(onPauseStateChange.mock.calls[0][0].pausedAt).toBeNull();
  });
});

describe('the running pill', () => {
  const pill = (over: Partial<Todo> = {}, extra: Record<string, unknown> = {}) => render(
    <LanguageProvider>
      <FloatingTimer todo={makeTodo(over)} isPaused={false} onClick={() => {}} onTogglePause={() => {}} {...extra} />
    </LanguageProvider>,
  );

  it('reads elapsed time with a unit, not a clock time', () => {
    pill();
    const chip = screen.getByTestId('floating-timer');
    expect(chip).toHaveTextContent('24m');
    expect(chip.textContent).not.toMatch(/\d\d:\d\d/);
  });

  it('with onFinish, its button opens Finish (stop from the pill: Finish, Done)', () => {
    const onFinish = vi.fn();
    const onClick = vi.fn();
    pill({}, { onFinish, onClick });
    click(screen.getByRole('button', { name: 'Finish' }));
    expect(onFinish).toHaveBeenCalledTimes(1);
    expect(onClick).not.toHaveBeenCalled();
  });

  // Owner report "这个 pause is not working": the pill's only button was Finish,
  // so a tap meant to pause opened the finish step. Pause now sits beside it.
  it('with onFinish, Pause still pauses from the pill and never opens Finish', () => {
    const onFinish = vi.fn();
    const onClick = vi.fn();
    const onTogglePause = vi.fn();
    pill({}, { onFinish, onClick, onTogglePause });
    click(screen.getByRole('button', { name: 'Pause' }));
    expect(onTogglePause).toHaveBeenCalledTimes(1);
    expect(onFinish).not.toHaveBeenCalled();
    expect(onClick).not.toHaveBeenCalled();
  });

  it('a paused pill offers Resume beside Finish', () => {
    pill({}, { onFinish: vi.fn(), isPaused: true, pauseState: { pausedAt: NOW.getTime() - 60_000, totalPausedMs: 0 } });
    expect(screen.getByRole('button', { name: 'Resume' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Finish' })).toBeInTheDocument();
  });
});

describe('helpers', () => {
  it('formats elapsed time with units', () => {
    expect(formatElapsedShort(45, 'en')).toBe('45s');
    expect(formatElapsedShort(12 * 60 + 4, 'en')).toBe('12m');
    expect(formatElapsedShort(3600 + 5 * 60, 'en')).toBe('1h 5m');
    expect(formatElapsedShort(12 * 60, 'zh')).toBe('12分钟');
  });

  it('only one task is Ongoing: the timer started last', () => {
    const at = (m: number) => new Date(2026, 5, 10, 9, m).toISOString();
    expect(pickOngoingTaskId(
      [{ id: 'a', timer_started_at: at(5) }, { id: 'b', timer_started_at: at(20) }],
      [{ parentId: 'c', step: { timer_started_at: at(10) } }],
    )).toBe('b');
    expect(pickOngoingTaskId([{ id: 'a', timer_started_at: at(5) }], [{ parentId: 'c', step: { timer_started_at: at(30) } }])).toBe('c');
    expect(pickOngoingTaskId([], [])).toBeNull();
  });

  it('the note goes on the task, or on the moment of a detached session, and never after a stale stop', async () => {
    const updateTodo = vi.fn();
    const editMoment = vi.fn();
    expect(await saveFocusNote({ note: 'x', title: 'T', todoId: 't', existingNote: 'old', result: { momentId: null }, updateTodo, editMoment })).toBe(true);
    expect(updateTodo).toHaveBeenCalledWith('t', { note: 'old\nx' });
    expect(await saveFocusNote({ note: 'y', title: 'T', todoId: 't', result: { momentId: 'm1' }, updateTodo, editMoment })).toBe(true);
    expect(editMoment).toHaveBeenCalledWith('m1', { text: 'T · y' });
    expect(await saveFocusNote({ note: 'z', title: 'T', todoId: 't', result: { momentId: null, stale: true }, updateTodo, editMoment })).toBe(false);
    expect(await saveFocusNote({ note: '  ', title: 'T', todoId: 't', result: { momentId: null }, updateTodo, editMoment })).toBe(false);
    expect(updateTodo).toHaveBeenCalledTimes(1);
    expect(focusNoteText(null, 'a')).toBe('a');
  });

  it('the pill reserves its height plus a gap at the bottom of scroll areas, only when it rests low (pm-05)', () => {
    expect(pillReservePx(650, 844)).toBe(844 - 650 + 24);
    expect(pillReservePx(120, 844)).toBe(0); // dragged up the screen on desktop
    expect(pillReservePx(Number.NaN, 844)).toBe(0);
  });

  it('Save confirms in plain words', () => {
    expect(focusSavedText(12 * 60, 'en', false)).toBe('Saved 12 min');
    expect(focusSavedText(30, 'zh', true)).toBe('已保存 1 分钟，任务完成');
  });
});
