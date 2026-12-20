import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FloatingTimer, FocusTimerOverlay } from '@/components/FocusTimerOverlay';
import { LanguageProvider } from '@/hooks/useLanguage';
import { getTimerLayout, resetTimerLayoutForTests } from '@/lib/timerLayout';
import type { Todo } from '@/hooks/useTodos';

// Phones run the timer as the small sheet with the pill, like desktop (owner,
// 2026-12-20: the full journal page was too big, "I prefer how it was before").
// The journal page (design B, with pencilled Pause / Finish and the round
// bubble) stays behind `?timer=page` so the two can be compared.

const NOW = new Date(2026, 5, 10, 15, 0, 0);
const todo = {
  id: 'journal-1',
  title: 'Draft project notes',
  tags: [],
  timer_started_at: new Date(2026, 5, 10, 14, 48, 0).toISOString(),
  timer_ended_at: null,
  timer_seconds: 0,
} as unknown as Todo;

const realWidth = window.innerWidth;
const setWidth = (w: number) => Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: w });

function renderOverlay() {
  const fns = { onMinimize: vi.fn(), onComplete: vi.fn(), onSaveAndContinue: vi.fn(), onCancel: vi.fn() };
  render(
    <LanguageProvider>
      <FocusTimerOverlay todo={todo} {...fns} />
    </LanguageProvider>,
  );
  return fns;
}

const renderPill = (extra: Record<string, unknown> = {}) => render(
  <LanguageProvider>
    <FloatingTimer todo={todo} isPaused={false} onClick={() => {}} onTogglePause={() => {}} onFinish={() => {}} {...extra} />
  </LanguageProvider>,
);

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
  setWidth(realWidth);
  resetTimerLayoutForTests();
  window.history.replaceState(null, '', '/');
});

describe('phone (390px): the small sheet and the pill by default', () => {
  beforeEach(() => setWidth(390));

  it('the running timer is the compact sheet, not a full page', () => {
    const { onSaveAndContinue } = renderOverlay();
    const panel = screen.getByTestId('focus-panel');
    expect(panel).toHaveAttribute('data-layout', 'b');
    expect(screen.getByTestId('focus-clock')).toHaveTextContent('12:00');
    act(() => { fireEvent.click(screen.getByTestId('focus-finish')); });
    expect(screen.getByText('What did you do?')).toBeInTheDocument();
    act(() => { fireEvent.click(screen.getByRole('button', { name: 'Save' })); });
    expect(onSaveAndContinue).toHaveBeenCalledTimes(1);
  });

  it('minimised, the timer is the pill with its Finish button inside', () => {
    const onFinish = vi.fn();
    const onClick = vi.fn();
    renderPill({ onFinish, onClick });
    const chip = screen.getByTestId('floating-timer');
    expect(chip).not.toHaveAttribute('data-bubble');
    expect(chip).toHaveTextContent('12m');
    const finish = screen.getByTestId('floating-timer-finish');
    expect(finish).toHaveAccessibleName('Finish');
    act(() => { fireEvent.click(finish); });
    expect(onFinish).toHaveBeenCalledTimes(1);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('?timerLayout is desktop-only: a phone stays on the sheet', () => {
    window.history.replaceState(null, '', '/?timerLayout=c');
    expect(getTimerLayout()).toBe('b');
    renderOverlay();
    expect(screen.getByTestId('focus-panel')).toHaveAttribute('data-layout', 'b');
  });
});

describe('phone (390px) with ?timer=page: the journal page to compare', () => {
  beforeEach(() => {
    setWidth(390);
    window.history.replaceState(null, '', '/?timer=page');
  });

  it('renders the journal page with Pause and Finish as pencilled buttons', () => {
    const { onSaveAndContinue } = renderOverlay();
    const panel = screen.getByTestId('focus-panel');
    expect(panel).toHaveAttribute('data-layout', 'journal');
    expect(panel).toHaveAttribute('data-step', 'running');
    expect(screen.getByTestId('focus-clock')).toHaveTextContent('12:00');
    expect(within(panel).getByRole('heading', { level: 2 })).toHaveTextContent('Draft project notes');

    const pause = screen.getByRole('button', { name: 'Pause' });
    const finish = screen.getByTestId('focus-finish');
    expect(finish).toHaveAccessibleName('Finish');
    // Real buttons with a drawn outline, at least 48px tall, Finish the primary one.
    for (const b of [pause, finish]) {
      expect(b.tagName).toBe('BUTTON');
      expect(b.className).toMatch(/\bh-12\b/);
      expect(b.className).toMatch(/focus-visible:ring-2/);
      expect(b.querySelector('[data-handdrawn="sketch"]')).not.toBeNull();
    }
    expect(finish).toHaveAttribute('data-ink-button', 'primary');
    expect(pause).toHaveAttribute('data-ink-button', 'quiet');
    expect(finish.className).toMatch(/bg-primary\//);
    expect(finish.textContent).toBe('Finish');
    expect(pause.textContent).toBe('Pause');

    // Finish still opens "What did you do?" + Save.
    act(() => { fireEvent.click(finish); });
    expect(screen.getByText('What did you do?')).toBeInTheDocument();
    act(() => { fireEvent.click(screen.getByRole('button', { name: 'Save' })); });
    expect(onSaveAndContinue).toHaveBeenCalledTimes(1);
  });

  it('?timerLayout is desktop-only: a phone stays on the journal page', () => {
    window.history.replaceState(null, '', '/?timer=page&timerLayout=c');
    expect(getTimerLayout()).toBe('b');
    renderOverlay();
    expect(screen.getByTestId('focus-panel')).toHaveAttribute('data-layout', 'journal');
  });

  it('minimised, the timer is the round journal bubble (steps keep their pill)', () => {
    renderPill();
    const chip = screen.getByTestId('floating-timer');
    expect(chip).toHaveAttribute('data-bubble', 'journal');
    expect(screen.getByTestId('timer-bubble-ring')).toBeInTheDocument();
    expect(chip).toHaveTextContent('12m');
    cleanup();
    renderPill({ pill: true });
    expect(screen.getByTestId('floating-timer')).not.toHaveAttribute('data-bubble');
    expect(screen.queryByTestId('floating-timer-group')).toBeNull();
  });

  it('a small pencilled Finish sits beside the bubble: one tap to the Save step, without opening the bubble', () => {
    // Owner: "可以加 finish" (the bubble alone made ending + saving three taps).
    const onClick = vi.fn();
    const onFinish = vi.fn();
    renderPill({ onClick, onFinish });
    const finish = screen.getByTestId('floating-timer-finish');
    expect(finish.tagName).toBe('BUTTON');
    expect(finish).toHaveAccessibleName('Finish · Draft project notes');
    expect(finish.textContent).toBe('Finish');
    expect(finish).toHaveAttribute('data-ink-button', 'primary');
    expect(finish.querySelector('[data-handdrawn="sketch"]')).not.toBeNull();
    expect(finish.className).toMatch(/\bh-11\b/);
    expect(finish.className).toMatch(/focus-visible:ring-2/);
    // Not nested inside the bubble's own role=button.
    expect(screen.getByTestId('floating-timer').contains(finish)).toBe(false);

    act(() => { fireEvent.click(finish); });
    expect(onFinish).toHaveBeenCalledTimes(1);
    expect(onClick).not.toHaveBeenCalled();
    act(() => { fireEvent.keyDown(finish, { key: 'Enter' }); });
    expect(onClick).not.toHaveBeenCalled();

    act(() => { fireEvent.click(screen.getByTestId('floating-timer')); });
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onFinish).toHaveBeenCalledTimes(1);
  });

  it('the bubble Finish speaks Chinese, and is absent without an onFinish', () => {
    localStorage.setItem('app-language', 'zh');
    renderPill();
    const finish = screen.getByTestId('floating-timer-finish');
    expect(finish.textContent).toBe('结束');
    expect(finish).toHaveAccessibleName('结束 · Draft project notes');
    cleanup();
    renderPill({ onFinish: undefined });
    expect(screen.getByTestId('floating-timer')).toHaveAttribute('data-bubble', 'journal');
    expect(screen.queryByTestId('floating-timer-finish')).toBeNull();
  });
});

describe('desktop (1024px) is unchanged', () => {
  it('keeps the sheet and the pill, even with ?timer=page', () => {
    window.history.replaceState(null, '', '/?timerLayout=c');
    expect(getTimerLayout()).toBe('c');
    resetTimerLayoutForTests();
    window.history.replaceState(null, '', '/?timer=page');
    renderOverlay();
    expect(screen.getByTestId('focus-panel')).toHaveAttribute('data-layout', 'b');
    cleanup();
    renderPill();
    expect(screen.getByTestId('floating-timer')).not.toHaveAttribute('data-bubble');
    expect(screen.getByRole('button', { name: 'Finish' })).toBeInTheDocument();
  });
});
