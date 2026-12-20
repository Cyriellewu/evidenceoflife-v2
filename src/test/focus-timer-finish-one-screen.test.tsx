import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FocusTimerOverlay } from '@/components/FocusTimerOverlay';
import { LanguageProvider } from '@/hooks/useLanguage';
import { defaultTaskDone } from '@/lib/focusTarget';
import { resetFocusTargetsForTests, writeFocusTarget } from '@/lib/focusTargetStore';
import { resetTimerLayoutForTests } from '@/lib/timerLayout';
import type { Todo } from '@/hooks/useTodos';

// Owner: "截止时间当时也不能改，只能后一步才能改 … 弄2个界面也不知道在干些什么".
// Ending a session is one screen: start and end are time fields right there,
// the duration follows them, "Task is done" has a sensible default, and Save
// saves. No "change" link that opens a second view.

const NOW = new Date(2026, 5, 10, 15, 0, 0);
let seq = 0;
const makeTodo = (minutesAgo: number, over: Partial<Todo> = {}) => ({
  id: `one-screen-${++seq}`,
  title: 'Write report',
  tags: [],
  progress: 20,
  timer_started_at: new Date(NOW.getTime() - minutesAgo * 60_000).toISOString(),
  timer_ended_at: null,
  timer_seconds: 0,
  plan_started_at: null,
  plan_ended_at: null,
  ...over,
}) as unknown as Todo;

function setup(todo: Todo, initialStep: 'running' | 'finish' = 'finish') {
  const fns = { onMinimize: vi.fn(), onComplete: vi.fn(), onSaveAndContinue: vi.fn(), onFinishAt: vi.fn(), onCancel: vi.fn() };
  render(
    <LanguageProvider>
      <FocusTimerOverlay todo={todo} {...fns} layout="b" initialStep={initialStep} />
    </LanguageProvider>,
  );
  return fns;
}

const click = (el: HTMLElement) => act(() => { fireEvent.click(el); });
const done = () => screen.getByRole('checkbox', { name: 'Task is done' });
const save = () => screen.getByRole('button', { name: 'Save' });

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
});

describe('defaultTaskDone', () => {
  it('a chosen target: done once it is reached', () => {
    expect(defaultTaskDone({ elapsedSec: 45 * 60, chosenTargetMin: 45, plannedMin: 90 })).toBe(true);
    expect(defaultTaskDone({ elapsedSec: 44 * 60, chosenTargetMin: 45, plannedMin: null })).toBe(false);
  });

  it('no chosen target (or open): done once the planned length is reached', () => {
    expect(defaultTaskDone({ elapsedSec: 60 * 60, chosenTargetMin: undefined, plannedMin: 60 })).toBe(true);
    expect(defaultTaskDone({ elapsedSec: 30 * 60, chosenTargetMin: null, plannedMin: 60 })).toBe(false);
    expect(defaultTaskDone({ elapsedSec: 60 * 60, chosenTargetMin: null, plannedMin: 60 })).toBe(true);
  });

  it('no target and no plan: never ticked by default (the silent 25 min does not count)', () => {
    expect(defaultTaskDone({ elapsedSec: 3 * 3600, chosenTargetMin: undefined, plannedMin: null })).toBe(false);
  });
});

describe('the one finish screen', () => {
  it('Finish shows start, end, duration, note, Task is done and Save at once: no "change" step', () => {
    setup(makeTodo(30), 'running');
    click(screen.getByTestId('focus-finish'));
    expect(screen.getByTestId('focus-panel')).toHaveAttribute('data-step', 'finish');
    expect((screen.getByLabelText('Start time') as HTMLInputElement).value).toBe('14:30');
    expect((screen.getByLabelText('End time') as HTMLInputElement).value).toBe('15:00');
    expect(screen.getByTestId('focus-finish-duration')).toHaveTextContent('30m');
    expect(screen.getByLabelText('What did you do?')).toBeInTheDocument();
    expect(done()).toBeInTheDocument();
    expect(save()).toBeInTheDocument();
    expect(screen.queryByText(/change/i)).toBeNull();
    expect(screen.queryByRole('button', { name: /Ends/ })).toBeNull();
  });

  it('editing the end changes the duration live and the saved duration; nothing new opens', () => {
    const { onFinishAt } = setup(makeTodo(60));
    const before = screen.getByTestId('focus-panel').querySelectorAll('input, button').length;
    act(() => { fireEvent.change(screen.getByLabelText('End time'), { target: { value: '14:40' } }); });
    expect(screen.getByTestId('focus-finish-duration')).toHaveTextContent('40m');
    // Only the quiet "Now" reset appears beside the end; no second panel.
    expect(screen.getByTestId('focus-panel').querySelectorAll('input, button').length).toBe(before + 1);
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    click(save());
    const [elapsed, , completed, endedAtISO] = onFinishAt.mock.calls[0];
    expect(elapsed).toBe(40 * 60);
    expect(completed).toBe(false);
    expect(new Date(endedAtISO).getTime()).toBe(new Date(2026, 5, 10, 14, 40).getTime());
  });

  it('"Now" puts the end back to now', () => {
    setup(makeTodo(60));
    act(() => { fireEvent.change(screen.getByLabelText('End time'), { target: { value: '14:40' } }); });
    click(screen.getByRole('button', { name: 'Now' }));
    expect((screen.getByLabelText('End time') as HTMLInputElement).value).toBe('15:00');
    expect(screen.getByTestId('focus-finish-duration')).toHaveTextContent('1h');
  });

  it('an end before the start blocks Save', () => {
    const { onFinishAt, onSaveAndContinue } = setup(makeTodo(30));
    act(() => { fireEvent.change(screen.getByLabelText('End time'), { target: { value: '14:10' } }); });
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(save()).toBeDisabled();
    click(save());
    expect(onFinishAt).not.toHaveBeenCalled();
    expect(onSaveAndContinue).not.toHaveBeenCalled();
  });

  it('Task is done starts ticked when the chosen target was reached; Save completes the task', () => {
    const todo = makeTodo(30);
    writeFocusTarget(todo.id, todo.timer_started_at, 25);
    const { onComplete, onSaveAndContinue } = setup(todo);
    expect(done()).toHaveAttribute('aria-checked', 'true');
    click(save());
    expect(onSaveAndContinue).not.toHaveBeenCalled();
    expect(onComplete).toHaveBeenCalledWith(30 * 60, 100);
  });

  it('Task is done starts unticked short of the target; Save keeps the task open and logs the session', () => {
    const todo = makeTodo(10);
    writeFocusTarget(todo.id, todo.timer_started_at, 25);
    const { onComplete, onSaveAndContinue } = setup(todo);
    expect(done()).toHaveAttribute('aria-checked', 'false');
    click(save());
    expect(onComplete).not.toHaveBeenCalled();
    expect(onSaveAndContinue).toHaveBeenCalledWith(10 * 60, 20);
  });

  it('without a chosen target it follows the planned length, and moving the end re-evaluates it', () => {
    const { onFinishAt } = setup(makeTodo(60, {
      plan_started_at: new Date(2026, 5, 10, 9, 0).toISOString(),
      plan_ended_at: new Date(2026, 5, 10, 9, 45).toISOString(),
    }));
    expect(done()).toHaveAttribute('aria-checked', 'true');
    act(() => { fireEvent.change(screen.getByLabelText('End time'), { target: { value: '14:30' } }); });
    expect(done()).toHaveAttribute('aria-checked', 'false');
    click(save());
    expect(onFinishAt.mock.calls[0][2]).toBe(false);
  });

  it('a tap on Task is done wins over the default', () => {
    const todo = makeTodo(10);
    const { onComplete } = setup(todo);
    expect(done()).toHaveAttribute('aria-checked', 'false');
    click(done());
    expect(done()).toHaveAttribute('aria-checked', 'true');
    click(save());
    expect(onComplete).toHaveBeenCalledWith(10 * 60, 100);
  });

  it('a done session with an edited end completes through onFinishAt', () => {
    const { onFinishAt } = setup(makeTodo(60));
    act(() => { fireEvent.change(screen.getByLabelText('End time'), { target: { value: '14:50' } }); });
    click(done());
    click(save());
    const [elapsed, progress, completed] = onFinishAt.mock.calls[0];
    expect([elapsed, progress, completed]).toEqual([50 * 60, 100, true]);
  });
});
