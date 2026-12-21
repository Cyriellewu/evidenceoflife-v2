import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FocusTimerOverlay } from '@/components/FocusTimerOverlay';
import { LanguageProvider } from '@/hooks/useLanguage';
import { resetFocusTargetsForTests, writeFocusTarget } from '@/lib/focusTargetStore';
import { resetTimerLayoutForTests } from '@/lib/timerLayout';
import type { Todo } from '@/hooks/useTodos';

// Owner: "截止时间当时也不能改，只能后一步才能改 … 弄2个界面也不知道在干些什么", then
// (2026-12-21) "default 进度条到百分百 … 所以 default 就是已经结束的".
// Ending a session is one screen: the session's times as quiet fields, one
// progress bar at 100% and Done. Below 100% the task stays open with that progress.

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
const bar = () => screen.getByRole('slider', { name: 'Progress' });
const save = () => screen.getByTestId('focus-save');
const lower = (steps: number) => { for (let i = 0; i < steps; i++) act(() => { fireEvent.keyDown(bar(), { key: 'ArrowLeft' }); }); };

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

describe('the one finish screen', () => {
  it('Finish shows the times, the duration, the bar at 100% and Done at once: no "change" step, no note', () => {
    setup(makeTodo(30), 'running');
    click(screen.getByTestId('focus-finish'));
    expect(screen.getByTestId('focus-panel')).toHaveAttribute('data-step', 'finish');
    expect((screen.getByLabelText('Start time') as HTMLInputElement).value).toBe('14:30');
    expect((screen.getByLabelText('End time') as HTMLInputElement).value).toBe('15:00');
    expect(screen.getByTestId('focus-finish-duration')).toHaveTextContent('30m');
    expect(screen.queryByLabelText('What did you do?')).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(bar()).toHaveAttribute('aria-valuenow', '100');
    expect(save()).toHaveTextContent('Done');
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
    const [elapsed, progress, completed, endedAtISO] = onFinishAt.mock.calls[0];
    expect(elapsed).toBe(40 * 60);
    expect([progress, completed]).toEqual([100, true]);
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

  it('untouched, Done completes the task, even short of the target', () => {
    const todo = makeTodo(10);
    writeFocusTarget(todo.id, todo.timer_started_at, 25);
    const { onComplete, onSaveAndContinue } = setup(todo);
    click(save());
    expect(onSaveAndContinue).not.toHaveBeenCalled();
    expect(onComplete).toHaveBeenCalledWith(10 * 60, 100);
  });

  it('the bar starts at 100% even when the task already had some progress', () => {
    setup(makeTodo(10, { progress: 65 }));
    expect(bar()).toHaveAttribute('aria-valuenow', '100');
    expect(screen.getByTestId('focus-progress-value')).toHaveTextContent('100%');
  });

  it('below 100%: the button says so, the task stays open and the session is logged with that progress', () => {
    const { onComplete, onSaveAndContinue } = setup(makeTodo(30));
    lower(7);
    expect(save()).toHaveTextContent('Save 65%');
    click(save());
    expect(onComplete).not.toHaveBeenCalled();
    expect(onSaveAndContinue).toHaveBeenCalledWith(30 * 60, 65);
  });

  it('below 100% with an edited end: logged through onFinishAt, not completed', () => {
    const { onFinishAt } = setup(makeTodo(60));
    act(() => { fireEvent.change(screen.getByLabelText('End time'), { target: { value: '14:50' } }); });
    lower(10);
    click(save());
    const [elapsed, progress, completed] = onFinishAt.mock.calls[0];
    expect([elapsed, progress, completed]).toEqual([50 * 60, 50, false]);
  });

  it('Keep going and Finish again start the bar over at 100%', () => {
    setup(makeTodo(30), 'running');
    click(screen.getByTestId('focus-finish'));
    lower(4);
    click(screen.getByRole('button', { name: 'Keep going' }));
    click(screen.getByTestId('focus-finish'));
    expect(bar()).toHaveAttribute('aria-valuenow', '100');
  });
});
