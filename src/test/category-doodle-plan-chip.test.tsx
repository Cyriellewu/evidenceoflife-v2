import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// PlanView (Tasks) with the real useTodos hook in demo mode, so adds, updates,
// deletes and restores run the app's real state logic without a backend. The
// action spies wrap the real functions, so we can assert what PlanView called.
const { authValue } = vi.hoisted(() => ({
  authValue: { user: { id: 'demo-user' }, isDemo: true, authReady: true },
}));
vi.mock('@/integrations/supabase/client', async () => {
  const { createSupabaseMock } = await import('./helpers/supabaseMock');
  const mock = createSupabaseMock();
  return { supabase: { ...mock.supabase, storage: { from: () => ({ createSignedUrl: async () => ({ data: null, error: { message: 'offline' } }) }) } } };
});
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => authValue }));
// The timeline pane is covered separately; here we only need the Tasks pane.
vi.mock('@/components/views/PlanTimelineView', () => ({ PlanTimelineView: () => <div data-testid="timeline-stub" /> }));

import { PlanView } from '@/components/views/PlanView';
import { useTodos } from '@/hooks/useTodos';
import { LanguageProvider } from '@/hooks/useLanguage';

const DATE = '2026-06-10';

function Harness() {
  const api = useTodos(DATE, { sideEffects: false });
  return (
    <PlanView
      date={DATE}
      todos={api.todos}
      pastDayOpenTodos={api.pastDayOpenTodos}
      stepsByParent={api.stepsByParent}
      toggleRecurring={api.toggleRecurring}
      addTodo={api.addTodo}
      updateTodo={api.updateTodo}
      deleteTodo={api.deleteTodo}
      restoreTodo={api.restoreTodo}
      addStep={api.addStep}
      toggleStep={api.toggleStep}
      deleteStep={api.deleteStep}
      startStepTimer={api.startStepTimer}
      stopStepTimer={api.stopStepTimer}
      updateStepPlanTime={api.updateStepPlanTime}
      updateStepTitle={api.updateStepTitle}
      updateStepLink={api.updateStepLink}
    />
  );
}

beforeEach(() => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
    { x: 0, y: 0, left: 0, top: 0, right: 600, bottom: 800, width: 600, height: 800, toJSON: () => ({}) } as DOMRect,
  );
  localStorage.setItem('app-language', 'en');
  localStorage.setItem('plan-list-default', 'grouped');
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('Plan task card category chip', () => {
  const chipOf = (row: HTMLElement, label: string) => within(row).getByText(label).parentElement as HTMLElement;

  it('draws the category doodle in the tag chip instead of the plain checklist line icon', async () => {
    render(<LanguageProvider><Harness /></LanguageProvider>);
    await screen.findByText('Draft project notes');
    fireEvent.change(screen.getByPlaceholderText('Add a task...'), { target: { value: 'Study for the exam' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add task' }));
    const row = (await screen.findByText('Study for the exam')).closest('[draggable]') as HTMLElement;
    const chip = chipOf(row, 'Study');
    const svg = chip.querySelector('svg')!;
    expect(svg.getAttribute('data-category')).toBe('study');
    // Same 11px box the line icon used; decorative because the label sits next to it.
    expect(svg.getAttribute('width')).toBe('11');
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(chip.textContent).toBe('Study');
  });

  it('a Work task gets the work doodle, and an unknown tag the fallback doodle', async () => {
    render(<LanguageProvider><Harness /></LanguageProvider>);
    const row = (await screen.findByText('Draft project notes')).closest('[draggable]') as HTMLElement;
    // The seeded task is tagged "focus", which is not a category.
    expect(chipOf(row, 'Focus').querySelector('svg')!.getAttribute('data-category')).toBe('fallback');
    fireEvent.change(screen.getByPlaceholderText('Add a task...'), { target: { value: 'Polish my resume' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add task' }));
    const added = (await screen.findByText('Polish my resume')).closest('[draggable]') as HTMLElement;
    expect(added.querySelector('svg[data-category="work"]')).toBeTruthy();
  });
});
