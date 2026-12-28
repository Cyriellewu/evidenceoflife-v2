import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The Tasks pane is the journal page: a task is words written on the dot grid, not a
// boxed card; meta is quiet inline text, not pills; and a task has one edit entry
// (tap the title), with no per-row "Add note" link.
const { authValue } = vi.hoisted(() => ({
  authValue: { user: { id: 'demo-user' }, isDemo: true, authReady: true },
}));
vi.mock('@/integrations/supabase/client', async () => {
  const { createSupabaseMock } = await import('./helpers/supabaseMock');
  const mock = createSupabaseMock();
  return { supabase: { ...mock.supabase, storage: { from: () => ({ createSignedUrl: async () => ({ data: null, error: { message: 'offline' } }) }) } } };
});
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => authValue }));
vi.mock('@/components/views/PlanTimelineView', () => ({ PlanTimelineView: () => <div data-testid="timeline-stub" /> }));
vi.mock('@/lib/geolocation', () => ({ getGeoPosition: vi.fn(async () => ({ lat: 40.8, lng: -73.96 })), classifyGeoError: () => 'other' }));
vi.mock('@/lib/geoClient', () => ({ reversePlace: vi.fn(async () => null) }));
vi.mock('@/components/views/DayRouteSheet', () => ({ DayRouteCard: () => null }));

import { PlanView } from '@/components/views/PlanView';
import { TodayView } from '@/components/views/TodayView';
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

describe('Tasks pane rows are written on the page, not boxed', () => {
  it('a task row has no card border or fill, no pill meta and no Add note link', async () => {
    render(<LanguageProvider><Harness /></LanguageProvider>);
    const title = await screen.findByText('Draft project notes');
    const card = title.closest('[data-testid="plan-task-card"]') as HTMLElement;
    expect(card.className).not.toMatch(/(^|\s)border(\s|$)/);
    expect(card.className).not.toMatch(/(^|\s)(dark:)?bg-/);
    expect(card.className).not.toMatch(/rounded-\[/);
    expect(card.getAttribute('style') ?? '').not.toMatch(/background|border|box-shadow/);
    const meta = within(card).getByTestId('plan-task-meta');
    expect(meta.textContent).toMatch(/Planned/);
    // Meta is quiet text: no grey filled boxes. The only chips are the small
    // colour-tinted tags the owner picked (look b, 2026-12-24), tinted from the
    // tag colour, never a grey bg- class.
    expect(meta.querySelectorAll('[class*="bg-"]')).toHaveLength(0);
    for (const chip of Array.from(meta.querySelectorAll<HTMLElement>('[class*="rounded-full"]'))) {
      if (chip.getAttribute('aria-hidden') === 'true') continue; // the step-timer dot
      expect(chip).toHaveAttribute('data-testid', 'task-tag-chip');
      // jsdom drops color-mix() from inline styles, so check the tint is not a grey utility fill instead.
      expect(chip.className).not.toMatch(/(^|\s)bg-/);
    }
    expect(within(card).queryByText(/Add note/)).toBeNull();
    expect(within(card).queryByRole('button', { name: /note/i })).toBeNull();
  });

  it('tags are quiet text with a coloured icon (no chip fill); the old ?tags= comparison switch is gone', async () => {
    window.history.replaceState(null, '', '/demo-app?tags=c');
    try {
      render(<LanguageProvider><Harness /></LanguageProvider>);
      const title = await screen.findByText('Draft project notes');
      const card = title.closest('[data-testid="plan-task-card"]') as HTMLElement;
      const tag = within(card).getByTestId('plan-task-tag');
      const chip = within(tag).getByTestId('task-tag-chip');
      // Owner 2026-12-28 (Reminders-style rows): no pill, the icon carries the tag colour.
      expect(chip.className).not.toMatch(/rounded-full|(^|\s)bg-|(^|\s)px-/);
      expect(chip.getAttribute('style') ?? '').not.toMatch(/background/);
      expect(chip).toHaveTextContent('Focus');
      expect(card.querySelector('[data-tag-style]')).toBeNull();
    } finally {
      window.history.replaceState(null, '', '/');
    }
  });

  it('a free-typed tag with no colour of its own ("Focus", "面试") takes its category colour on the icon (PM audit, 2026-12-28)', async () => {
    render(<LanguageProvider><Harness /></LanguageProvider>);
    const title = await screen.findByText('Draft project notes');
    const card = title.closest('[data-testid="plan-task-card"]') as HTMLElement;
    const chip = within(within(card).getByTestId('plan-task-tag')).getByTestId('task-tag-chip');
    const icon = chip.firstElementChild as HTMLElement;
    expect(icon.style.color).not.toBe('');
    expect(icon.style.color).not.toMatch(/foreground/);
  });

  it('tag and work type wrap as one nowrap unit, so a lone work type never orphans under the title', async () => {
    render(<LanguageProvider><Harness /></LanguageProvider>);
    const title = await screen.findByText('Draft project notes');
    const card = title.closest('[data-testid="plan-task-card"]') as HTMLElement;
    const meta = within(card).getByTestId('plan-task-meta');
    const chip = within(meta).getByTestId('work-type-chip');
    const group = chip.closest('[data-testid="plan-task-meta-group"]') as HTMLElement;
    expect(group).not.toBeNull();
    expect(group.className).toMatch(/whitespace-nowrap/);
    expect(meta.contains(group)).toBe(true);
    // The tag sits in the same unit as the work type.
    expect(group.textContent).toMatch(/Focus/);
  });

  it('the task checkbox is a hand-inked ring', async () => {
    render(<LanguageProvider><Harness /></LanguageProvider>);
    const title = await screen.findByText('Draft project notes');
    const row = title.closest('[draggable]') as HTMLElement;
    const box = within(row).getAllByTestId('doodle-checkbox')[0];
    expect(box).toHaveAttribute('data-round', 'true');
    expect(within(box).getByTestId('doodle-circle')).toBeInTheDocument();
  });

  it('the list page has no hint line that could sit on the composer', async () => {
    render(<LanguageProvider><Harness /></LanguageProvider>);
    await screen.findByText('Draft project notes');
    expect(screen.queryByTestId('tasks-next-line')).toBeNull();
    expect(document.querySelector('[data-today-pane]')).toHaveClass('recap-paper');
  });

  it('on desktop the task composer is a ruled line on the page, not a glass pill', async () => {
    render(<LanguageProvider><Harness /></LanguageProvider>);
    await screen.findByText('Draft project notes');
    const box = await screen.findByTestId('composer-box');
    expect(box).toHaveAttribute('data-variant', 'ruled');
    expect(box.className).not.toContain('glass-capsule');
    expect(box.className).not.toMatch(/rounded/);
    expect(screen.queryByTestId('composer-fade')).toBeNull();
    const send = screen.getByRole('button', { name: 'Add task' }).querySelector('span');
    expect(send?.className).not.toContain('glass-capsule');
    expect(send?.className).not.toContain('bg-primary');
  });
});

describe('Recap task cards have one edit entry', () => {
  const todo = {
    id: 't-short', title: 'Morning reset', is_completed: true, date: DATE, tags: [],
    timer_started_at: new Date(`${DATE}T07:12:00`).toISOString(),
    timer_ended_at: new Date(`${DATE}T07:34:00`).toISOString(),
    timer_seconds: 22 * 60, note: null, created_at: new Date(`${DATE}T07:12:00`).toISOString(), user_id: 'u1',
  };

  function renderRecap(onUpdateTodo = vi.fn()) {
    render(
      <LanguageProvider>
        <TodayView
          selectedDate={new Date(`${DATE}T15:00:00`)}
          onSelectedDateChange={vi.fn()}
          getMomentsForDate={() => []}
          todayMode="recap"
          historyMoments={[]}
          allMoments={[]}
          completedTodos={[todo] as never}
          allTodos={[todo] as never}
          onAddMoment={vi.fn(async () => undefined)}
          onEditMoment={vi.fn()}
          onDeleteMoment={vi.fn()}
          onUpdateTodo={onUpdateTodo}
        />
      </LanguageProvider>,
    );
    return onUpdateTodo;
  }

  it('shows no Add note link; tapping the title opens one editor that can add the note', async () => {
    const onUpdateTodo = renderRecap();
    expect(screen.queryByTestId('recap-notes-toggle')).toBeNull();
    expect(screen.queryByText(/Add note/)).toBeNull();
    fireEvent.click(screen.getAllByText('Morning reset')[0]);
    const note = await screen.findByTestId('recap-todo-note-input');
    fireEvent.change(note, { target: { value: 'felt calm' } });
    // Saved like a moment's edit: the editor's Save (or a tap outside), not on blur.
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save' })); });
    expect(onUpdateTodo).toHaveBeenCalledWith('t-short', { note: 'felt calm' });
  });
});
