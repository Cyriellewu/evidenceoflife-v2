import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FocusTimerOverlay } from '@/components/FocusTimerOverlay';
import type { Todo } from '@/hooks/useTodos';

// (No LanguageProvider: the default context renders zh copy and raw keys.)
// A forgotten timer: started 10:00, it is now 15:00. The owner types a time in
// the editable "Ends at" row and then presses the big end button. The session
// must end at the typed time, not at "now".
const NOW = new Date(2026, 5, 10, 15, 0, 0);
const START = new Date(2026, 5, 10, 10, 0, 0);

const todo = {
  id: 't1',
  title: 'Forgotten stretch',
  tags: [],
  progress: 0,
  timer_started_at: START.toISOString(),
  timer_ended_at: null,
  timer_seconds: 0,
  plan_ended_at: null,
} as unknown as Todo;

function setup() {
  const onComplete = vi.fn();
  const onSaveAndContinue = vi.fn();
  const onFinishAt = vi.fn();
  render(
    <FocusTimerOverlay
      todo={todo}
      layout="c"
      onMinimize={vi.fn()}
      onComplete={onComplete}
      onSaveAndContinue={onSaveAndContinue}
      onFinishAt={onFinishAt}
      onCancel={vi.fn()}
      onUpdateEndTime={vi.fn()}
    />,
  );
  return { onComplete, onSaveAndContinue, onFinishAt };
}

function typeEndTime(value: string) {
  fireEvent.click(screen.getByText(/结束于 --:--/));
  const input = document.querySelector('input[type="time"]') as HTMLInputElement;
  fireEvent.change(input, { target: { value } });
}

vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });

describe('FocusTimerOverlay end with an edited time', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterEach(() => vi.useRealTimers());

  it('Complete from the stop panel ends at the typed time, not now', () => {
    const { onComplete, onFinishAt } = setup();
    typeEndTime('11:00');
    act(() => { fireEvent.click(screen.getByTitle('Stop')); });
    act(() => { fireEvent.click(screen.getByText('focus.completeTask')); });

    expect(onComplete).not.toHaveBeenCalled();
    expect(onFinishAt).toHaveBeenCalledTimes(1);
    const [elapsed, , completed, endedAtISO] = onFinishAt.mock.calls[0];
    expect(new Date(endedAtISO).getTime()).toBe(new Date(2026, 5, 10, 11, 0, 0).getTime());
    expect(elapsed).toBe(3600);
    expect(completed).toBe(true);
  });

  it('the Complete button on the forgotten card uses the typed time', () => {
    const { onFinishAt } = setup();
    typeEndTime('12:30');
    act(() => { fireEvent.click(screen.getByText('完成于')); });

    expect(onFinishAt).toHaveBeenCalledTimes(1);
    const [elapsed, , , endedAtISO] = onFinishAt.mock.calls[0];
    expect(new Date(endedAtISO).getTime()).toBe(new Date(2026, 5, 10, 12, 30, 0).getTime());
    expect(elapsed).toBe(9000);
  });

  it('without an edit, End still means now', () => {
    const { onComplete, onFinishAt } = setup();
    act(() => { fireEvent.click(screen.getByTitle('Stop')); });
    act(() => { fireEvent.click(screen.getByText('focus.completeTask')); });
    expect(onFinishAt).not.toHaveBeenCalled();
    expect(onComplete).toHaveBeenCalledWith(5 * 3600, 100);
  });
});
