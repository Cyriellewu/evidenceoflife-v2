import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FocusTimerOverlay } from '@/components/FocusTimerOverlay';
import type { Todo } from '@/hooks/useTodos';

// Every way of ending a session from the overlay must honour an end time the
// user typed. (Default language context renders zh copy and raw i18n keys.)
const NOW = new Date(2026, 5, 10, 15, 0, 0);
const START = new Date(2026, 5, 10, 10, 0, 0);
let seq = 0;

const makeTodo = (over: Partial<Todo> = {}) => ({
  id: `end-paths-${++seq}`,
  title: 'Forgotten stretch',
  tags: [],
  progress: 0,
  timer_started_at: START.toISOString(),
  timer_ended_at: null,
  timer_seconds: 0,
  plan_ended_at: null,
  ...over,
}) as unknown as Todo;

function setup(todo: Todo = makeTodo()) {
  const fns = {
    onMinimize: vi.fn(),
    onComplete: vi.fn(),
    onSaveAndContinue: vi.fn(),
    onFinishAt: vi.fn(),
    onCancel: vi.fn(),
    onUpdateEndTime: vi.fn(),
  };
  // Classic layout (?timerLayout=c): the ring and sheet layouts have their own tests.
  const view = render(<FocusTimerOverlay todo={todo} layout="c" {...fns} />);
  return { ...fns, todo, view };
}

const endMs = (h: number, m: number) => new Date(2026, 5, 10, h, m, 0).getTime();
const openStop = () => act(() => { fireEvent.click(screen.getByTitle('Stop')); });
const stopEndInput = () => screen.getByLabelText('结束时间') as HTMLInputElement;
const typeInStopPanel = (value: string) => {
  fireEvent.click(screen.getByText('修改'));
  fireEvent.change(stopEndInput(), { target: { value } });
};
const typeInClockRow = (value: string) => {
  fireEvent.click(screen.getByText(/结束于 --:--/));
  fireEvent.change(document.querySelector('input[type="time"]') as HTMLInputElement, { target: { value } });
};

vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });

describe('FocusTimerOverlay: every end path keeps the typed end time', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterEach(() => vi.useRealTimers());

  it('the stop panel itself has an end-time editor, and Complete saves that time', () => {
    const { onComplete, onFinishAt } = setup();
    openStop();
    typeInStopPanel('11:00');
    act(() => { fireEvent.click(screen.getByText('focus.completeTask')); });
    expect(onComplete).not.toHaveBeenCalled();
    expect(onFinishAt).toHaveBeenCalledTimes(1);
    const [elapsed, , completed, iso] = onFinishAt.mock.calls[0];
    expect(new Date(iso).getTime()).toBe(endMs(11, 0));
    expect(elapsed).toBe(3600);
    expect(completed).toBe(true);
  });

  it('the stop panel clock shows the length up to the typed end, not the live clock', () => {
    setup();
    openStop();
    expect(screen.getByText('05:00:00')).toBeTruthy();
    typeInStopPanel('11:30');
    expect(screen.getByText('01:30:00')).toBeTruthy();
  });

  it('Save & continue (end phase) after typing the end logs the session at that time', () => {
    const { onSaveAndContinue, onFinishAt } = setup();
    openStop();
    typeInStopPanel('12:15');
    act(() => { fireEvent.click(screen.getByText('focus.endPhase')); });
    expect(onSaveAndContinue).not.toHaveBeenCalled();
    const [elapsed, , completed, iso] = onFinishAt.mock.calls[0];
    expect(new Date(iso).getTime()).toBe(endMs(12, 15));
    expect(elapsed).toBe(8100);
    expect(completed).toBe(false);
  });

  it('Record (partial progress) after typing the end uses that time', () => {
    const { onSaveAndContinue, onFinishAt } = setup(makeTodo({ progress: 40 }));
    openStop();
    typeInStopPanel('10:30');
    act(() => { fireEvent.click(screen.getByText('focus.recordProgress')); });
    expect(onSaveAndContinue).not.toHaveBeenCalled();
    const [elapsed, progress, completed, iso] = onFinishAt.mock.calls[0];
    expect(new Date(iso).getTime()).toBe(endMs(10, 30));
    expect(elapsed).toBe(1800);
    expect(progress).toBe(40);
    expect(completed).toBe(false);
  });

  it('an end typed on the clock face and confirmed with Enter stays pending and is used by End', () => {
    const { onFinishAt, onComplete } = setup();
    typeInClockRow('11:00');
    fireEvent.keyDown(document.querySelector('input[type="time"]') as HTMLInputElement, { key: 'Enter' });
    // editor closed, pending end still visible instead of "--:--"
    expect(screen.queryByText('结束于', { selector: 'span' })).not.toBeNull();
    expect(screen.getByText(/结束于 11:00/)).toBeTruthy();
    openStop();
    act(() => { fireEvent.click(screen.getByText('focus.completeTask')); });
    expect(onComplete).not.toHaveBeenCalled();
    expect(new Date(onFinishAt.mock.calls[0][3]).getTime()).toBe(endMs(11, 0));
  });

  it('the check button ends the session at the typed time', () => {
    const { onFinishAt } = setup();
    typeInClockRow('11:20');
    const input = document.querySelector('input[type="time"]') as HTMLInputElement;
    act(() => { fireEvent.click(input.nextElementSibling as HTMLElement); });
    expect(onFinishAt).toHaveBeenCalledTimes(1);
    expect(new Date(onFinishAt.mock.calls[0][3]).getTime()).toBe(endMs(11, 20));
  });

  it('discarding the edit (x) really discards it: End means now again', () => {
    const { onFinishAt, onComplete } = setup();
    typeInClockRow('11:00');
    const input = document.querySelector('input[type="time"]') as HTMLInputElement;
    act(() => { fireEvent.click(input.nextElementSibling!.nextElementSibling as HTMLElement); });
    openStop();
    act(() => { fireEvent.click(screen.getByText('focus.completeTask')); });
    expect(onFinishAt).not.toHaveBeenCalled();
    expect(onComplete).toHaveBeenCalledWith(5 * 3600, 100);
  });

  it('"Now" in the stop panel resets the edit', () => {
    const { onFinishAt, onComplete } = setup();
    openStop();
    typeInStopPanel('11:00');
    fireEvent.click(screen.getByText('现在'));
    act(() => { fireEvent.click(screen.getByText('focus.completeTask')); });
    expect(onFinishAt).not.toHaveBeenCalled();
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it('minimising (tap outside unmounts the overlay) does not lose the typed end', () => {
    const todo = makeTodo();
    const first = setup(todo);
    typeInClockRow('11:45');
    first.view.unmount();
    const second = setup(todo);
    openStop();
    expect(stopEndInput().value).toBe('11:45');
    act(() => { fireEvent.click(screen.getByText('focus.completeTask')); });
    expect(second.onComplete).not.toHaveBeenCalled();
    expect(new Date(second.onFinishAt.mock.calls[0][3]).getTime()).toBe(endMs(11, 45));
  });

  it('a stopped session clears its saved draft', () => {
    const todo = makeTodo();
    const first = setup(todo);
    openStop();
    typeInStopPanel('11:00');
    act(() => { fireEvent.click(screen.getByText('focus.completeTask')); });
    first.view.unmount();
    setup(todo);
    openStop();
    expect(screen.queryByLabelText('结束时间')).toBeNull();
  });

  it('an end before the start (or in the future) blocks End instead of saving now', () => {
    const { onComplete, onFinishAt } = setup();
    openStop();
    typeInStopPanel('09:00'); // would roll to tomorrow = future
    expect(screen.getByRole('alert')).toBeTruthy();
    const complete = screen.getByText('focus.completeTask').closest('button') as HTMLButtonElement;
    expect(complete.disabled).toBe(true);
    act(() => { fireEvent.click(complete); });
    expect(onComplete).not.toHaveBeenCalled();
    expect(onFinishAt).not.toHaveBeenCalled();
  });

  it('a forgotten timer from yesterday: the stop panel edit lands on the chosen day', () => {
    const yStart = new Date(2026, 5, 9, 22, 0, 0);
    const { onFinishAt } = setup(makeTodo({ timer_started_at: yStart.toISOString() }));
    openStop();
    typeInStopPanel('23:30');
    act(() => { fireEvent.click(screen.getByText('focus.completeTask')); });
    expect(new Date(onFinishAt.mock.calls[0][3]).getTime()).toBe(new Date(2026, 5, 9, 23, 30, 0).getTime());
  });
});

describe('FocusTimerOverlay layout: nothing is cut off', () => {
  it('shows the whole title (no line clamp) and keeps the task-progress line outside the ring', () => {
    setup(makeTodo({ title: '准备季度规划评审材料并同步给整个领导团队以及所有相关的合作伙伴负责人', progress: 65 }));
    const h2 = screen.getByRole('heading', { level: 2 });
    expect(h2.className).not.toMatch(/line-clamp/);
    expect(h2.className).toContain('break-words');
    const line = screen.getByTestId('focus-task-line');
    expect(screen.getByTestId('focus-ring').contains(line)).toBe(false);
    expect(line.className).toContain('flex-wrap');
    expect(line.textContent).toContain('65%');
  });
});
