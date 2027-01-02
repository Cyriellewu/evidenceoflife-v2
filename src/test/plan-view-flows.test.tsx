import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useRef, useState } from 'react';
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
import { Toaster } from '@/components/ui/toaster';
import { saveAutoStopNotice } from '@/lib/autoStopNotice';

const DATE = '2026-06-10';
type Spies = Record<'addTodo' | 'updateTodo' | 'deleteTodo' | 'restoreTodo', ReturnType<typeof vi.fn>>;
let spies: Spies;

let carryExtra = false;
let restingExtra = false;
// A task the forgotten-timer guard stopped: the row shape useTimerAutoStop writes.
let autoStoppedExtra = false;
const AUTO_STOP_END = '2026-06-08T20:00:00.000Z';
let withMoments = false;
// A carried task held in state, so updateTodo patches it like useTodos patches pastDayOpenTodos.
let carryLive = false;
function Harness() {
  const api = useTodos(DATE, { sideEffects: false });
  const apiRef = useRef(api);
  apiRef.current = api;
  const [liveCarry, setLiveCarry] = useState<typeof api.todos>([]);
  // Created once per render tree so call history survives re-renders.
  const [stable] = useState(() => {
    const wrap = <K extends keyof Spies>(key: K) =>
      vi.fn((...args: unknown[]) => (apiRef.current[key] as (...a: unknown[]) => unknown)(...args));
    const update = wrap('updateTodo');
    const updateTodo = vi.fn((id: string, patch: Partial<(typeof api.todos)[number]>) => {
      setLiveCarry(rows => rows.map(t => (t.id === id ? { ...t, ...patch } : t)));
      return update(id, patch);
    });
    return { addTodo: wrap('addTodo'), updateTodo, deleteTodo: wrap('deleteTodo'), restoreTodo: wrap('restoreTodo') };
  });
  if (carryLive && liveCarry.length === 0 && api.todos[0]) {
    setLiveCarry([{
      ...api.todos[0], id: 'carry-live', title: 'LeetCode carried', date: '2026-06-07', is_completed: false, parent_due_id: null,
      timer_started_at: null, timer_ended_at: null, timer_seconds: 0, plan_started_at: null, plan_ended_at: null,
    }]);
  }
  Object.assign(spies, stable);
  return (
    <>
      <PlanView
        date={DATE}
        todos={api.todos}
        pastDayOpenTodos={carryExtra && api.todos[0]
          ? [...api.pastDayOpenTodos, { ...api.todos[0], id: 'carry-1', title: 'Carried errand', date: '2026-06-08', is_completed: false, parent_due_id: null }]
          : restingExtra && api.todos[0]
            ? [...api.pastDayOpenTodos, {
              ...api.todos[0], id: 'rest-1', title: 'Reopened errand', date: '2026-06-08', is_completed: false, parent_due_id: null,
              timer_started_at: new Date(Date.now() - 30 * 60_000).toISOString(),
              timer_ended_at: new Date(Date.now() - 60_000).toISOString(), timer_seconds: 1200,
            }]
            : autoStoppedExtra && api.todos[0]
              ? [...api.pastDayOpenTodos, {
                ...api.todos[0], id: 'auto-1', title: 'Five problems', date: '2026-06-08', is_completed: false, parent_due_id: null,
                timer_started_at: null, timer_ended_at: AUTO_STOP_END, timer_seconds: 8 * 3600,
              }]
              : carryLive ? [...api.pastDayOpenTodos, ...liveCarry] : api.pastDayOpenTodos}
        onAddMoment={withMoments ? (async () => null) : undefined}
        stepsByParent={api.stepsByParent}
        toggleRecurring={api.toggleRecurring}
        addTodo={spies.addTodo as unknown as typeof api.addTodo}
        updateTodo={spies.updateTodo as unknown as typeof api.updateTodo}
        deleteTodo={spies.deleteTodo as unknown as typeof api.deleteTodo}
        restoreTodo={spies.restoreTodo as unknown as typeof api.restoreTodo}
        addStep={api.addStep}
        toggleStep={api.toggleStep}
        deleteStep={api.deleteStep}
        startStepTimer={api.startStepTimer}
        stopStepTimer={api.stopStepTimer}
        updateStepPlanTime={api.updateStepPlanTime}
        updateStepTitle={api.updateStepTitle}
        updateStepLink={api.updateStepLink}
      />
      <Toaster />
    </>
  );
}

function renderPlan() {
  spies = {} as Spies;
  render(<LanguageProvider><Harness /></LanguageProvider>);
}

/** The row's leading circle button (the task checkbox). */
function checkboxFor(title: string) {
  const row = screen.getByText(title).closest('[draggable]') as HTMLElement;
  return within(row).getAllByRole('button')[0];
}

beforeEach(() => {
  // jsdom has no layout: give the task column a real width so the docked composer renders.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
    { x: 0, y: 0, left: 0, top: 0, right: 600, bottom: 800, width: 600, height: 800, toJSON: () => ({}) } as DOMRect,
  );
  localStorage.setItem('app-language', 'en');
  localStorage.setItem('plan-list-default', 'grouped');
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); carryExtra = false; restingExtra = false; autoStoppedExtra = false; withMoments = false; carryLive = false; });

describe('PlanView tasks', () => {
  it('the composer has the shared "+" that opens one inline row of options (no sheet)', async () => {
    withMoments = true;
    renderPlan();
    await screen.findByText('Draft project notes');
    expect(screen.queryByTestId('composer-options')).toBeNull();
    const plus = screen.getByTestId('composer-plus');
    expect(plus).toHaveAttribute('aria-label', 'Add');
    fireEvent.click(plus);
    const row = screen.getByTestId('composer-options');
    expect(plus).toHaveAttribute('aria-expanded', 'true');
    // Only what works for a task: Photo and Place log a Recap moment, Reminder opens the task options,
    // To Notes parks the typed line in Notes.
    expect(within(row).getAllByRole('button').map(b => b.textContent)).toEqual(['Photo', 'Place', 'Reminder', 'To Notes']);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('without a moment handler the Tasks row offers only Reminder and To Notes', async () => {
    renderPlan();
    await screen.findByText('Draft project notes');
    fireEvent.click(screen.getByTestId('composer-plus'));
    expect(within(screen.getByTestId('composer-options')).getAllByRole('button').map(b => b.textContent)).toEqual(['Reminder', 'To Notes']);
  });

  it('keeps the work-type chip laid out while its popover is open so the popover never drifts to the top-left', async () => {
    renderPlan();
    const row = (await screen.findByText('Draft project notes')).closest('[draggable]') as HTMLElement;
    const chip = within(row).getByTestId('work-type-chip');
    // No work type chosen yet: hidden, and never revealed on hover (a row that
    // grows under the pointer made the desktop list flicker, owner 2027-01-02).
    expect(chip.className).toContain('hidden');
    expect(chip.className).not.toMatch(/group-hover/);
    fireEvent.click(chip);
    const heading = await screen.findByText('Work Type');
    const deep = within(heading.parentElement!.parentElement as HTMLElement).getByRole('button', { name: /^Deep/ });
    // Open: the anchor must be laid out (not display:none) even though the pointer left the row.
    expect(chip.className).toContain('inline-flex');
    expect(chip.className).not.toContain('hidden');
    // Picking a type (which can make the chip duplicate the tag and hide it) keeps the anchor while open.
    fireEvent.click(deep);
    expect(chip.className).not.toContain('hidden');
  });

  it('sets the work type from the row menu, and only then shows the chip', async () => {
    localStorage.removeItem('eol-work-type-overrides-v1');
    renderPlan();
    const row = (await screen.findByText('Draft project notes')).closest('[draggable]') as HTMLElement;
    const chip = within(row).getByTestId('work-type-chip');
    expect(chip.className).toContain('hidden');
    fireEvent.contextMenu(row);
    const sub = await screen.findByTestId('task-menu-work-type');
    fireEvent.keyDown(sub, { key: 'ArrowRight' });
    fireEvent.click(await screen.findByRole('menuitem', { name: /^Deep/ }));
    await waitFor(() => expect(within(row).getByTestId('work-type-chip').className).not.toContain('hidden'));
    expect(within(row).getByTestId('work-type-chip').textContent).toMatch(/Deep/);
  });

  it('lists the day\'s tasks from the shared todos', async () => {
    renderPlan();
    expect(await screen.findByText('Draft project notes')).toBeInTheDocument();
    // Finished tasks ("Morning reset", "Call home") are filed under the collapsed archive.
    expect(screen.queryByText('Call home')).not.toBeInTheDocument();
  });

  it('adds a task into a time segment from the segment "+" row', async () => {
    renderPlan();
    await screen.findByText('Draft project notes');
    fireEvent.click(screen.getByTitle('Add to Morning'));
    const input = await screen.findByRole('textbox', { name: 'Add to Morning' });
    fireEvent.change(input, { target: { value: 'Stretch for ten minutes' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    await waitFor(() => expect(spies.addTodo).toHaveBeenCalledTimes(1));
    expect(spies.addTodo.mock.calls[0].slice(0, 2)).toEqual(['Stretch for ten minutes', 'morning']);
    const added = await screen.findByText('Stretch for ten minutes');
    expect(added).toBeInTheDocument();
    // The new row sits under the Morning header, not Afternoon/Evening.
    const morningHeader = screen.getByText('Morning');
    const afternoonHeader = screen.getByText('Afternoon');
    expect(morningHeader.compareDocumentPosition(added) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(added.compareDocumentPosition(afternoonHeader) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('adds a task from the composer into the default segment', async () => {
    renderPlan();
    await screen.findByText('Draft project notes');
    const input = screen.getByPlaceholderText('Add a task...');
    fireEvent.change(input, { target: { value: 'Water the plants' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add task' }));
    await waitFor(() => expect(spies.addTodo).toHaveBeenCalledTimes(1));
    expect(spies.addTodo.mock.calls[0][0]).toBe('Water the plants');
    expect(await screen.findByText('Water the plants')).toBeInTheDocument();
    expect(input).toHaveValue('');
  });

  it('spells a misheard brand name right before saving the task', async () => {
    renderPlan();
    await screen.findByText('Draft project notes');
    fireEvent.change(screen.getByPlaceholderText('Add a task...'), { target: { value: '回复linkedinin' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add task' }));
    await waitFor(() => expect(spies.addTodo).toHaveBeenCalledTimes(1));
    expect(spies.addTodo.mock.calls[0][0]).toBe('回复LinkedIn');
  });

  it('reads "tomorrow 3pm" from the composer: previews the day and time, then files the task there', async () => {
    renderPlan();
    await screen.findByText('Draft project notes');
    const input = screen.getByPlaceholderText('Add a task...');
    // The demo is pinned to Wed 8 Apr 2026, so "tomorrow" is Thu 9 Apr.
    fireEvent.change(input, { target: { value: 'Buy milk tomorrow 3pm' } });
    expect(await screen.findByTestId('task-when-chip')).toHaveTextContent('Thu · 15:00');
    fireEvent.click(screen.getByRole('button', { name: 'Add task' }));
    await waitFor(() => expect(spies.addTodo).toHaveBeenCalledTimes(1));
    const [title, , , options] = spies.addTodo.mock.calls[0];
    expect(title).toBe('Buy milk');
    expect(options).toMatchObject({ date: '2026-04-09' });
    expect(new Date(options.plan_started_at).getHours()).toBe(15);
    expect(new Date(options.plan_ended_at).getTime() - new Date(options.plan_started_at).getTime()).toBe(30 * 60_000);
    // Not this day's task, so it is not listed here.
    expect(screen.queryByText('Buy milk')).not.toBeInTheDocument();
  });

  it('a typed time alone plans the task on the viewed day', async () => {
    renderPlan();
    await screen.findByText('Draft project notes');
    const input = screen.getByPlaceholderText('Add a task...');
    fireEvent.change(input, { target: { value: 'Call the dentist 9:30 am' } });
    expect(await screen.findByTestId('task-when-chip')).toHaveTextContent('09:30');
    fireEvent.click(screen.getByRole('button', { name: 'Add task' }));
    await waitFor(() => expect(spies.addTodo).toHaveBeenCalledTimes(1));
    const [title, , , options] = spies.addTodo.mock.calls[0];
    expect(title).toBe('Call the dentist');
    expect(options.date).toBeUndefined();
    expect(options.plan_started_at).toBe(new Date('2026-06-10T09:30:00').toISOString());
    expect(await screen.findByText('Call the dentist')).toBeInTheDocument();
  });

  it('shows no day/time preview for plain text or a bare "tonight"', async () => {
    renderPlan();
    await screen.findByText('Draft project notes');
    fireEvent.change(screen.getByPlaceholderText('Add a task...'), { target: { value: 'Water the plants' } });
    expect(screen.queryByTestId('task-when-chip')).not.toBeInTheDocument();
    // "tonight" with no clock time keeps the task (and its words) where it is.
    fireEvent.change(screen.getByPlaceholderText('Add a task...'), { target: { value: 'Review notes tonight before bed' } });
    expect(screen.queryByTestId('task-when-chip')).not.toBeInTheDocument();
  });

  it('does not add a blank task', async () => {
    renderPlan();
    await screen.findByText('Draft project notes');
    fireEvent.click(screen.getByTitle('Add to Morning'));
    const input = await screen.findByRole('textbox', { name: 'Add to Morning' });
    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(spies.addTodo).not.toHaveBeenCalled();
  });

  it('checking a task complete updates it, shows the undo toast, and Undo restores it', async () => {
    renderPlan();
    await screen.findByText('Draft project notes');
    fireEvent.click(checkboxFor('Draft project notes'));

    await waitFor(() => expect(spies.updateTodo).toHaveBeenCalled());
    const [id, updates] = spies.updateTodo.mock.calls[0];
    expect(id).toBe(`demo-todo-2-${DATE}`);
    expect(updates).toMatchObject({ is_completed: true, progress: 100 });

    const undo = await screen.findByRole('button', { name: 'Undo' });
    expect(screen.getByText('Completed "Draft project notes"')).toBeInTheDocument();
    spies.updateTodo.mockClear();
    fireEvent.click(undo);

    await waitFor(() => expect(spies.updateTodo).toHaveBeenCalled());
    const [undoId, undoUpdates] = spies.updateTodo.mock.calls[0];
    expect(undoId).toBe(`demo-todo-2-${DATE}`);
    expect(undoUpdates).toMatchObject({ is_completed: false, progress: 65 });
  });

  it('ticking a task draws the tick then the strike, then files it in an opened Done group', async () => {
    renderPlan();
    await screen.findByText('Draft project notes');
    fireEvent.click(checkboxFor('Draft project notes'));

    // While it lingers in the open list: doodle tick (300ms) first, doodle strike (400ms after), no CSS line-through.
    const row = screen.getByText('Draft project notes').closest('[draggable]') as HTMLElement;
    await waitFor(() => expect(within(within(row).getByTestId('doodle-checkbox')).getByTestId('doodle-check').querySelector('path')).toHaveClass('doodle-draw', 'doodle-tick'));
    expect(within(row).getByTestId('doodle-strike')).toHaveClass('doodle-wipe', 'doodle-strike-in');
    expect(row.querySelector('.line-through')).toBeNull();

    // After the linger it moves to Done, and the Done group opens so the task is seen arriving.
    // Earlier finished tasks ("Call home") were hidden in the collapsed group; they show once it opens.
    expect(screen.queryByText('Call home')).not.toBeInTheDocument();
    await screen.findByText('Call home', {}, { timeout: 4000 });
    const doneRow = screen.getByText('Draft project notes').closest('[draggable]') as HTMLElement;
    expect(screen.getByRole('button', { name: /^Done\s*\d+/ })).toBeInTheDocument();
    // Filed away already done: the strike is drawn, not animated again.
    expect(within(doneRow).getByTestId('doodle-strike')).not.toHaveClass('doodle-wipe');
    expect(doneRow.querySelector('.line-through')).toBeNull();
  });

  it('deleting a task removes it, offers Undo, and Undo restores the same task', async () => {
    renderPlan();
    await screen.findByText('Draft project notes');
    const row = screen.getByText('Draft project notes').closest('[draggable]') as HTMLElement;
    fireEvent.click(within(row).getByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(screen.queryByText('Draft project notes')).not.toBeInTheDocument());
    expect(spies.deleteTodo).toHaveBeenCalledWith(`demo-todo-2-${DATE}`);

    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(await screen.findByText('Draft project notes')).toBeInTheDocument();
    expect(spies.restoreTodo).toHaveBeenCalledTimes(1);
    expect(spies.restoreTodo.mock.calls[0][0]).toMatchObject({ id: `demo-todo-2-${DATE}`, title: 'Draft project notes' });
  });
});

describe('PlanView type and carried-over marker', () => {
  it('segment headings use the headline step (not subhead or footnote)', async () => {
    renderPlan();
    await screen.findByText('Draft project notes');
    const heading = screen.getByText('Morning');
    expect(heading).toHaveClass('text-headline');
    expect(heading).not.toHaveClass('text-footnote', 'text-subhead');
  });

  it('a carried-over task shows a short muted date on the meta line, not as a column beside the title (owner: it squeezed the title)', async () => {
    carryExtra = true;
    renderPlan();
    const title = await screen.findByText('Carried errand');
    const marker = await screen.findByTestId('carried-day-marker');
    expect(marker).toHaveTextContent(/^Jun 8$/);
    expect(marker).not.toHaveClass('font-semibold');
    const card = title.closest('[data-testid="plan-task-card"]') as HTMLElement;
    expect(within(card).getByTestId('plan-task-meta').contains(marker)).toBe(true);
    // The title's own line holds only the title, so nothing takes its width.
    const titleP = title.closest('p') as HTMLElement;
    expect(titleP.parentElement!.contains(marker)).toBe(false);
    expect(titleP.className).not.toMatch(/line-clamp|truncate/);
  });

  it('zh: the carried date is a compact M/d on the meta line, never a sibling of the title', async () => {
    localStorage.setItem('app-language', 'zh');
    carryExtra = true;
    renderPlan();
    const title = await screen.findByText('Carried errand');
    const marker = await screen.findByTestId('carried-day-marker');
    expect(marker).toHaveTextContent(/^6\/8$/);
    const titleP = title.closest('p') as HTMLElement;
    expect(Array.from(titleP.parentElement!.children)).toEqual([titleP]);
    const card = title.closest('[data-testid="plan-task-card"]') as HTMLElement;
    expect(within(card).getByTestId('plan-task-meta').contains(marker)).toBe(true);
  });
});

describe('PlanView timer on a task carried over from an earlier day (owner report)', () => {
  it('starting it shows the running timer: the pill floats and the row reads as timing', async () => {
    carryLive = true;
    renderPlan();
    await screen.findByText('LeetCode carried');
    const row = screen.getByText('LeetCode carried').closest('[draggable]') as HTMLElement;
    expect(document.querySelector('[data-floating-timer]')).toBeNull();
    fireEvent.click(within(row).getByTestId('task-timer-button'));
    await waitFor(() => expect(spies.updateTodo).toHaveBeenCalledWith('carry-live', expect.objectContaining({ timer_ended_at: null })));
    await waitFor(() => expect(document.querySelector('[data-floating-timer]')).not.toBeNull());
    expect(document.querySelector('[data-floating-timer]')).toHaveTextContent('LeetCode carried');
    expect(within(row).getByTestId('task-timer-button')).toHaveAttribute('title', 'Show timer');
  });
});

describe('PlanView task row title height', () => {
  it('wraps the whole title (long words break), never clamped or cut with an ellipsis (owner dislikes truncation)', async () => {
    renderPlan();
    const title = await screen.findByText('Draft project notes');
    const p = title.closest('p') as HTMLElement;
    expect(p).toHaveClass('break-words', 'min-w-0');
    expect(p.className).not.toMatch(/\btruncate\b|line-clamp/);
    expect(p).toHaveAttribute('title', 'Draft project notes');
  });

  it('Reminders-style row: no chevron column; the step count toggles steps and the timer is one 44px target', async () => {
    renderPlan();
    const title = await screen.findByText('Draft project notes');
    const row = title.closest('[draggable]') as HTMLElement;
    // Owner 2026-12-28: the chevron column squeezed titles onto two lines. A task
    // with steps opens them from its step count on the meta line.
    const expand = within(row).getByRole('button', { name: 'Expand steps' });
    expect(expand).toHaveAttribute('data-testid', 'plan-task-progress');
    expect(within(row).getByTestId('plan-task-meta').contains(expand)).toBe(true);
    expect(expand).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(expand);
    expect(within(row).getByRole('button', { name: 'Collapse steps' })).toHaveAttribute('aria-expanded', 'true');
    // Title is regular weight (no bold serif).
    expect(title.closest('p')!.className).not.toMatch(/font-(semibold|bold)/);
    const timer = within(row).getByTestId('task-timer-button');
    expect(timer).toHaveClass('h-11', 'w-11', 'md:h-[34px]', 'md:w-[34px]');
    expect(timer).toHaveAccessibleName();
  });

  it('a task without steps has no phone chevron: "Add steps" is desktop-hover only and in the long-press menu', async () => {
    restingExtra = true;
    renderPlan();
    const title = await screen.findByText('Reopened errand');
    const row = title.closest('[draggable]') as HTMLElement;
    const add = within(row).getByRole('button', { name: 'Add steps' });
    expect(add.className).toMatch(/(^|\s)hidden(\s|$)/);
    expect(add.className).toContain('md:flex');
    expect(within(row).queryByRole('button', { name: 'Expand steps' })).toBeNull();
  });

  it('wraps expanded step titles instead of truncating them', async () => {
    renderPlan();
    const title = await screen.findByText('Draft project notes');
    const card = title.closest('[data-testid="plan-task-card"]') as HTMLElement;
    fireEvent.click(within(card).getByRole('button', { name: 'Expand steps' }));
    const step = within(within(card).getByTestId('plan-task-steps')).getByText('Outline the sections').closest('button') as HTMLElement;
    expect(step).toHaveClass('break-words', 'whitespace-normal');
    expect(step.className).not.toMatch(/\btruncate\b/);
  });
});

describe('PlanView reopened task with logged time', () => {
  it('shows no "Resume 20m" chip and no "… ago" rest time', async () => {
    restingExtra = true;
    renderPlan();
    const title = await screen.findByText('Reopened errand');
    const row = title.closest('[draggable]') as HTMLElement;
    expect(within(row).queryByText(/^Resume$/)).toBeNull();
    expect(within(row).queryByText(/\bago\b/)).toBeNull();
    expect(within(row).queryByText('20m')).toBeNull();
    // The timer button can still pick the work back up.
    expect(within(row).getByTitle('Resume timer')).toBeInTheDocument();
  });

  it('a task the 8h guard auto-stopped says so and shows the time it logged', async () => {
    autoStoppedExtra = true;
    saveAutoStopNotice('auto-1', { endISO: AUTO_STOP_END, sessionSec: 8 * 3600 });
    renderPlan();
    const title = await screen.findByText('Five problems');
    const row = title.closest('[draggable]') as HTMLElement;
    expect(within(row).getByTestId('plan-task-autostopped')).toHaveTextContent('Auto-stopped · 8h logged');
  });

  it('drops the auto-stopped note once the task has a newer session', async () => {
    autoStoppedExtra = true;
    saveAutoStopNotice('auto-1', { endISO: '2026-06-07T20:00:00.000Z', sessionSec: 8 * 3600 });
    renderPlan();
    const row = (await screen.findByText('Five problems')).closest('[draggable]') as HTMLElement;
    expect(within(row).queryByTestId('plan-task-autostopped')).toBeNull();
  });
});

describe('PlanView task card with steps', () => {
  it('keeps steps inside the task card with a single progress signal', async () => {
    renderPlan();
    const title = await screen.findByText('Draft project notes');
    const card = title.closest('[data-testid="plan-task-card"]') as HTMLElement;
    // Steps count is the one progress mark; the 65% pill and bottom-edge bar are gone.
    expect(within(card).getAllByTestId('plan-task-progress')).toHaveLength(1);
    expect(within(card).getByTestId('plan-task-progress')).toHaveTextContent('1/3');
    expect(within(card).queryByText('65%')).toBeNull();
    expect(within(card).getByTestId('plan-task-progress')).toHaveAttribute('title', expect.stringContaining('65%'));
    // Steps render inside the same card once expanded.
    expect(within(card).queryByText('Outline the sections')).toBeNull();
    fireEvent.click(within(card).getByRole('button', { name: 'Expand steps' }));
    const panel = within(card).getByTestId('plan-task-steps');
    expect(within(panel).getByText('Outline the sections')).toBeInTheDocument();
    expect(within(panel).getByText('Tidy references')).toBeInTheDocument();
  });

  it('adds a step from the quiet inline Add step row', async () => {
    renderPlan();
    const title = await screen.findByText('Draft project notes');
    const card = title.closest('[data-testid="plan-task-card"]') as HTMLElement;
    fireEvent.click(within(card).getByRole('button', { name: 'Expand steps' }));
    fireEvent.click(within(card).getByRole('button', { name: 'Add step' }));
    const input = within(card).getByPlaceholderText(/Add step or paste a link/);
    fireEvent.change(input, { target: { value: 'Send for review' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(await within(card).findByText('Send for review')).toBeInTheDocument();
  });

  it('shows one quiet timer control per idle step and reveals schedule/delete while editing it', async () => {
    renderPlan();
    const title = await screen.findByText('Draft project notes');
    const card = title.closest('[data-testid="plan-task-card"]') as HTMLElement;
    fireEvent.click(within(card).getByRole('button', { name: 'Expand steps' }));
    const step = within(card).getByText('Tidy references').closest('.group\\/step') as HTMLElement;
    const hiddenMore = within(step).getByRole('button', { name: 'Delete step' }).parentElement as HTMLElement;
    expect(hiddenMore).toHaveClass('hidden');
    fireEvent.click(within(step).getByText('Tidy references'));
    expect(within(step).getByRole('button', { name: 'Delete step' }).parentElement).not.toHaveClass('hidden');
  });

  it('shows a running indicator on the parent row when a step timer runs, collapsed or expanded', async () => {
    renderPlan();
    const title = await screen.findByText('Draft project notes');
    const card = title.closest('[data-testid="plan-task-card"]') as HTMLElement;
    expect(within(card).queryByTestId('plan-task-step-running')).toBeNull();
    fireEvent.click(within(card).getByRole('button', { name: 'Expand steps' }));
    fireEvent.click(within(card).getAllByRole('button', { name: 'Start step timer' })[0]);
    const badge = await within(card).findByTestId('plan-task-step-running');
    // elapsed with a unit, never a bare 07:04 that reads as a clock time (pm-15)
    expect(badge).toHaveTextContent(/^\d+(s|m)$/);
    // Still visible once the steps are collapsed again.
    fireEvent.click(within(card).getByRole('button', { name: 'Collapse steps' }));
    expect(within(card).getByTestId('plan-task-step-running')).toBeInTheDocument();
  });

  it('floats a capsule for a running step timer, labelled with the step, with no pause control', async () => {
    renderPlan();
    const title = await screen.findByText('Draft project notes');
    const card = title.closest('[data-testid="plan-task-card"]') as HTMLElement;
    expect(screen.queryByTestId('step-timer-capsule')).toBeNull();
    fireEvent.click(within(card).getByRole('button', { name: 'Expand steps' }));
    fireEvent.click(within(card).getAllByRole('button', { name: 'Start step timer' })[0]);
    const capsule = await screen.findByTestId('step-timer-capsule');
    expect(capsule).toHaveTextContent(/\d+(s|m)$/);
    expect(within(capsule).getByRole('button', { name: /^Draft project notes · / })).toBeInTheDocument();
    expect(within(capsule).queryByRole('button', { name: 'Pause' })).toBeNull();
    // Collapsing the steps keeps it: the capsule is the point when the list is scrolled away.
    fireEvent.click(within(card).getByRole('button', { name: 'Collapse steps' }));
    expect(screen.getAllByTestId('step-timer-capsule')).toHaveLength(1);
  });

  it('ticks the parent running badge from 0s to 1s as the clock advances', async () => {
    renderPlan();
    const title = await screen.findByText('Draft project notes');
    const card = title.closest('[data-testid="plan-task-card"]') as HTMLElement;
    fireEvent.click(within(card).getByRole('button', { name: 'Expand steps' }));
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'], now: new Date() });
    try {
      fireEvent.click(within(card).getAllByRole('button', { name: 'Start step timer' })[0]);
      const badge = within(card).getByTestId('plan-task-step-running');
      expect(badge).toHaveTextContent('0s');
      await act(async () => { vi.advanceTimersByTime(1000); });
      expect(within(card).getByTestId('plan-task-step-running')).toHaveTextContent('1s');
    } finally {
      vi.useRealTimers();
    }
  });

  it('renders a CJK title that wraps in full with the delete control moved off the collapsed row on phone', async () => {
    renderPlan();
    await screen.findByText('Draft project notes');
    const input = screen.getByPlaceholderText('Add a task...');
    fireEvent.change(input, { target: { value: '整理逐字稿' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add task' }));
    const cjk = await screen.findByText('整理逐字稿');
    const p = cjk.closest('p') as HTMLElement;
    expect(p).toHaveClass('break-words', 'min-w-0');
    expect(p.className).not.toMatch(/line-clamp|\btruncate\b/);
    const card = cjk.closest('[data-testid="plan-task-card"]') as HTMLElement;
    // Header trash is desktop-only so the title gets the phone row width.
    expect(within(card).getByRole('button', { name: 'Delete' })).toHaveClass('hidden', 'md:flex');
    expect(within(card).getByTestId('plan-task-meta')).toBeInTheDocument();
  });
});

// jsdom has no PointerEvent: give it one that carries coordinates and a pointer type.
if (typeof window.PointerEvent === 'undefined') {
  class PE extends MouseEvent {
    pointerId: number;
    pointerType: string;
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 1;
      this.pointerType = init.pointerType ?? 'touch';
    }
  }
  (window as unknown as { PointerEvent: unknown }).PointerEvent = PE;
}

// Radix context menu positions itself with DOMRect.fromRect, which jsdom lacks.
if (typeof globalThis.DOMRect === 'undefined') {
  (globalThis as unknown as { DOMRect: unknown }).DOMRect = {
    fromRect: (r: DOMRectInit = {}) => {
      const x = r.x ?? 0, y = r.y ?? 0, width = r.width ?? 0, height = r.height ?? 0;
      return { x, y, width, height, top: y, left: x, right: x + width, bottom: y + height, toJSON: () => ({}) };
    },
  };
}

describe('PlanView task delete on phone (owner report)', () => {
  function rowOf(title: string) {
    return screen.getByText(title).closest('[data-task-row]') as HTMLElement;
  }

  it('swiping a task row left reveals Delete; only tapping it deletes, with Undo', async () => {
    renderPlan();
    await screen.findByText('Draft project notes');
    const row = rowOf('Draft project notes');
    fireEvent.pointerDown(row, { clientX: 300, clientY: 100, pointerId: 1, pointerType: 'touch' });
    fireEvent.pointerMove(row, { clientX: 240, clientY: 100, pointerId: 1, pointerType: 'touch' });
    fireEvent.pointerMove(row, { clientX: 160, clientY: 100, pointerId: 1, pointerType: 'touch' });
    fireEvent.pointerUp(row, { clientX: 160, clientY: 100, pointerId: 1, pointerType: 'touch' });
    // Owner: the swipe alone must not delete.
    expect(spies.deleteTodo).not.toHaveBeenCalled();
    expect(screen.getByText('Draft project notes')).toBeInTheDocument();
    fireEvent.click(within(row.closest('[data-testid="swipe-row"]') as HTMLElement).getByTestId('swipe-delete'));
    await waitFor(() => expect(screen.queryByText('Draft project notes')).not.toBeInTheDocument());
    expect(spies.deleteTodo).toHaveBeenCalledWith(`demo-todo-2-${DATE}`);
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(await screen.findByText('Draft project notes')).toBeInTheDocument();
  });

  it('a short or rightward swipe keeps the task', async () => {
    renderPlan();
    await screen.findByText('Draft project notes');
    const row = rowOf('Draft project notes');
    fireEvent.pointerDown(row, { clientX: 100, clientY: 100, pointerId: 1, pointerType: 'touch' });
    fireEvent.pointerMove(row, { clientX: 200, clientY: 100, pointerId: 1, pointerType: 'touch' });
    fireEvent.pointerUp(row, { clientX: 200, clientY: 100, pointerId: 1, pointerType: 'touch' });
    fireEvent.pointerDown(row, { clientX: 300, clientY: 100, pointerId: 1, pointerType: 'touch' });
    fireEvent.pointerMove(row, { clientX: 270, clientY: 100, pointerId: 1, pointerType: 'touch' });
    fireEvent.pointerUp(row, { clientX: 270, clientY: 100, pointerId: 1, pointerType: 'touch' });
    expect(spies.deleteTodo).not.toHaveBeenCalled();
    expect(screen.getByText('Draft project notes')).toBeInTheDocument();
  });

  it('a long press never turns on repeat daily; it opens the task menu, which can delete', async () => {
    renderPlan();
    await screen.findByText('Draft project notes');
    const row = rowOf('Draft project notes');
    fireEvent.pointerDown(row, { clientX: 300, clientY: 100, pointerId: 1, pointerType: 'touch', button: 0 });
    await act(async () => { await new Promise(r => setTimeout(r, 900)); });
    fireEvent.pointerUp(row, { clientX: 300, clientY: 100, pointerId: 1, pointerType: 'touch' });
    // Repeat is unchanged: no daily badge, no "repeat daily" toast, title not recoloured.
    expect(within(rowOf('Draft project notes')).queryByRole('button', { name: /stop repeating/i })).toBeNull();
    expect(screen.queryByText(/Set to repeat daily/)).toBeNull();
    expect(screen.getByText('Draft project notes').closest('p')).not.toHaveClass('text-primary');
    const menu = await screen.findByRole('menu');
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Delete task' }));
    await waitFor(() => expect(screen.queryByText('Draft project notes')).not.toBeInTheDocument());
    expect(spies.deleteTodo).toHaveBeenCalledWith(`demo-todo-2-${DATE}`);
  });

  it('the × beside a new, empty step removes only that step, never the task', async () => {
    renderPlan();
    await screen.findByText('Draft project notes');
    // A fresh task with no steps: opening steps shows one empty step line.
    fireEvent.change(screen.getByPlaceholderText('Add a task...'), { target: { value: 'Water the plants' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add task' }));
    const card = (await screen.findByText('Water the plants')).closest('[data-testid="plan-task-card"]') as HTMLElement;
    fireEvent.click(within(card).getByRole('button', { name: 'Add steps' }));
    const panel = within(card).getByTestId('plan-task-steps');
    // A task with no steps asks for the first tiny step instead.
    expect(within(panel).getByPlaceholderText("What's the first tiny step?")).toBeInTheDocument();
    expect(within(panel).queryByPlaceholderText(/Add step or paste a link/)).toBeNull();
    // The steps panel offers no way to delete the whole task.
    expect(within(panel).queryByRole('button', { name: 'Delete task' })).toBeNull();
    fireEvent.click(within(panel).getByRole('button', { name: 'Remove step' }));
    expect(spies.deleteTodo).not.toHaveBeenCalled();
    expect(screen.getByText('Water the plants')).toBeInTheDocument();
    expect(within(card).queryByPlaceholderText("What's the first tiny step?")).toBeNull();
  });

  it('a step-less task asks for the first tiny step, and pasting a link there still adds a link step', async () => {
    renderPlan();
    await screen.findByText('Draft project notes');
    fireEvent.change(screen.getByPlaceholderText('Add a task...'), { target: { value: 'Book the dentist' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add task' }));
    const card = (await screen.findByText('Book the dentist')).closest('[data-testid="plan-task-card"]') as HTMLElement;
    fireEvent.click(within(card).getByRole('button', { name: 'Add steps' }));
    const input = within(card).getByPlaceholderText("What's the first tiny step?");
    fireEvent.paste(input, { clipboardData: { getData: () => 'https://example.com/booking' } });
    expect(await within(card).findByText('example.com')).toBeInTheDocument();
  });
});

describe('PlanView "To Notes" in the composer + row', () => {
  beforeEach(() => { localStorage.removeItem('sticky-notes-v2'); });

  const storedNotes = () => JSON.parse(localStorage.getItem('sticky-notes-v2') || '[]') as { title: string; items: { text: string }[] }[];

  it('parks the typed line in the "Later" note and clears the composer without adding a task', async () => {
    renderPlan();
    await screen.findByText('Draft project notes');
    const composer = screen.getByPlaceholderText('Add a task...');
    fireEvent.change(composer, { target: { value: 'Look up flights later' } });
    fireEvent.click(screen.getByTestId('composer-plus'));
    fireEvent.click(screen.getByTestId('composer-option-note'));
    expect(await screen.findByText('Saved to Notes')).toBeInTheDocument();
    expect(composer).toHaveValue('');
    expect(spies.addTodo).not.toHaveBeenCalled();
    const later = storedNotes().find(n => n.title === 'Later');
    expect(later?.items.map(i => i.text)).toEqual(['Look up flights later']);
    // The + row closes after the save.
    expect(screen.queryByTestId('composer-options')).toBeNull();
  });

  it('Undo takes the line back out of Notes and returns it to the composer', async () => {
    renderPlan();
    await screen.findByText('Draft project notes');
    const composer = screen.getByPlaceholderText('Add a task...');
    fireEvent.change(composer, { target: { value: 'Email the landlord' } });
    fireEvent.click(screen.getByTestId('composer-plus'));
    fireEvent.click(screen.getByTestId('composer-option-note'));
    await screen.findByText('Saved to Notes');
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(composer).toHaveValue('Email the landlord'));
    expect(storedNotes().find(n => n.title === 'Later')).toBeUndefined();
  });

  it('with nothing typed, To Notes saves nothing and puts the cursor in the composer', async () => {
    renderPlan();
    await screen.findByText('Draft project notes');
    fireEvent.click(screen.getByTestId('composer-plus'));
    fireEvent.click(screen.getByTestId('composer-option-note'));
    expect(screen.getByPlaceholderText('Add a task...')).toHaveFocus();
    expect(localStorage.getItem('sticky-notes-v2')).toBeNull();
    expect(screen.queryByText('Saved to Notes')).toBeNull();
  });
});

describe('PlanView Done fold (owner report)', () => {
  async function openDone() {
    renderPlan();
    await screen.findByText('Draft project notes');
    fireEvent.click(screen.getByRole('button', { name: /^Done\s*\d+/ }));
    return screen.findByText('Call home');
  }

  it('a done task is one quiet line: tick and title, no Done chip, tag line or action icons', async () => {
    const title = await openDone();
    const row = title.closest('[draggable]') as HTMLElement;
    expect(within(row).queryByText('Done')).toBeNull();
    expect(within(row).queryByTestId('plan-task-meta')).toBeNull();
    expect(within(row).queryByRole('button', { name: /Edit completion time|Expand steps|Delete/ })).toBeNull();
    expect(within(row).queryByTestId('task-timer-button')).toBeNull();
    // The title wraps; it never ends in an ellipsis.
    expect(row.querySelector('.truncate, .line-clamp-1, .line-clamp-2')).toBeNull();
    expect(within(row).getAllByTestId('doodle-strike').length).toBeGreaterThan(0);
  });

  it('the tick on a done task reopens it', async () => {
    const title = await openDone();
    const row = title.closest('[draggable]') as HTMLElement;
    fireEvent.click(within(row).getByRole('button', { name: 'Reopen task' }));
    await waitFor(() => expect(spies.updateTodo).toHaveBeenCalledWith(expect.stringContaining('demo-todo'), expect.objectContaining({ is_completed: false })));
  });

});
