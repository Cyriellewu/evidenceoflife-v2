import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import type { ReactNode } from 'react';

const invoke = vi.fn();
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: (...a: unknown[]) => invoke(...a) } } }));
vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en', t: (k: string) => k }) }));
const auth = { isDemo: false };
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => auth }));
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock('@/lib/undoToast', () => ({ showUndoToast: () => () => {} }));
vi.mock('@/components/ui/drawer', () => ({
  Drawer: ({ children, open }: { children: ReactNode; open: boolean }) => (open ? <div>{children}</div> : null),
  DrawerContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DrawerTitle: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

import { VoiceInputSheet } from '@/components/VoiceInputSheet';
import { buildPlanBlocks } from '@/components/views/planTimeline/buildPlanBlocks';
import type { Todo, AddTodoOptions } from '@/hooks/useTodos';

// Saturday 2026-12-12 14:30 local
const NOW = new Date(2026, 11, 12, 14, 30, 0);
const TODAY = '2026-12-12';

const mkProps = () => ({
  open: true,
  onOpenChange: vi.fn(),
  selectedDate: TODAY,
  onAddMoment: vi.fn().mockResolvedValue({ id: 'm1' }),
  onAddTodo: vi.fn(),
  onAddDue: vi.fn(),
  onDeleteMoment: vi.fn(),
  onDeleteTodo: vi.fn(),
  onDeleteDue: vi.fn(),
});

async function say(text: string) {
  const input = screen.getByPlaceholderText('chatbot.typePlaceholder');
  await act(async () => {
    fireEvent.change(input, { target: { value: text } });
    fireEvent.keyDown(input, { key: 'Enter' });
  });
}

describe('speak-your-plan review sheet', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    Element.prototype.scrollTo = vi.fn();
    invoke.mockReset();
    auth.isDemo = false;
  });
  afterEach(() => { vi.useRealTimers(); });

  it('a long spoken plan asks smart-input first and falls back to the local parse when it fails', async () => {
    const props = mkProps();
    render(<VoiceInputSheet {...props} />);
    await say('I wrote the report 2 hours ago, meeting at 4pm for an hour, buy fish oil');
    await screen.findByText('wrote the report', { selector: 'p' });
    expect(screen.getByText('meeting', { selector: 'p' })).toBeTruthy();
    expect(screen.getByText('buy fish oil', { selector: 'p' })).toBeTruthy();
    // invoke is unmocked here (resolves undefined), so the server attempt fails
    expect(invoke).toHaveBeenCalledTimes(1);
    // nothing is written until the user confirms
    expect(props.onAddTodo).not.toHaveBeenCalled();
    expect(props.onAddMoment).not.toHaveBeenCalled();
    // kind labels: done vs to-do
    expect(screen.getAllByText(/Done/).length).toBe(1);
    expect(screen.getAllByText(/To-do/).length).toBe(2);
  });

  it('Add all writes each item with the right fields', async () => {
    const props = mkProps();
    let n = 0;
    props.onAddTodo.mockImplementation(async () => ({ id: `t${++n}` }));
    render(<VoiceInputSheet {...props} />);
    await say('I wrote the report 2 hours ago, meeting at 4pm for an hour, buy fish oil');
    await screen.findByText(/chatbot.confirmAll/);
    fireEvent.click(screen.getByText(/chatbot.confirmAll/));
    await waitFor(() => expect(props.onAddTodo).toHaveBeenCalledTimes(3));

    const [done, meeting, plain] = props.onAddTodo.mock.calls as [string, string, AddTodoOptions | undefined][];
    expect(done[0]).toBe('wrote the report');
    expect(done[2]).toMatchObject({
      is_completed: true,
      progress: 100,
      timer_started_at: new Date(2026, 11, 12, 12, 30).toISOString(),
      timer_ended_at: new Date(2026, 11, 12, 13, 0).toISOString(),
      timer_seconds: 1800,
    });
    expect(meeting[0]).toBe('meeting');
    expect(meeting[1]).toBe('afternoon');
    expect(meeting[2]).toEqual({
      plan_started_at: new Date(2026, 11, 12, 16, 0).toISOString(),
      plan_ended_at: new Date(2026, 11, 12, 17, 0).toISOString(),
    });
    expect(plain).toEqual(['buy fish oil', 'anytime', undefined]);
  });

  it('removing an item keeps it out of Add all', async () => {
    const props = mkProps();
    props.onAddTodo.mockResolvedValue({ id: 't' });
    render(<VoiceInputSheet {...props} />);
    await say('买鱼油，交电费，下午四点开会');
    await screen.findByText('交电费', { selector: 'p' });
    const idx = screen.getAllByRole('button', { name: 'Remove' });
    expect(idx).toHaveLength(3);
    fireEvent.click(idx[1]); // 交电费
    expect(screen.queryByText('交电费', { selector: 'p' })).toBeNull();
    fireEvent.click(screen.getByText(/chatbot.confirmAll/));
    await waitFor(() => expect(props.onAddTodo).toHaveBeenCalledTimes(2));
    expect(props.onAddTodo.mock.calls.map(c => c[0])).toEqual(['买鱼油', '开会']);
  });

  it('editing the title, start and duration changes what is written', async () => {
    const props = mkProps();
    props.onAddTodo.mockResolvedValue({ id: 't' });
    render(<VoiceInputSheet {...props} />);
    await say('meeting at 4pm');
    await screen.findByText('meeting', { selector: 'p' });

    fireEvent.click(screen.getByText('meeting', { selector: 'p' }));
    const title = screen.getByDisplayValue('meeting');
    fireEvent.change(title, { target: { value: 'team sync' } });
    fireEvent.blur(title);

    const duration = screen.getByLabelText('Duration (minutes)') as HTMLInputElement;
    expect(duration.value).toBe('30');
    fireEvent.change(duration, { target: { value: '45' } });
    fireEvent.change(screen.getByDisplayValue('16:00'), { target: { value: '16:15' } });

    fireEvent.click(screen.getByText(/chatbot.confirmAdd/));
    await waitFor(() => expect(props.onAddTodo).toHaveBeenCalledTimes(1));
    const [t, seg, opts] = props.onAddTodo.mock.calls[0];
    expect(t).toBe('team sync');
    expect(seg).toBe('afternoon');
    expect(opts).toEqual({
      plan_started_at: new Date(2026, 11, 12, 16, 15).toISOString(),
      plan_ended_at: new Date(2026, 11, 12, 17, 0).toISOString(),
    });
  });

  it('a dictated "tomorrow" item goes to the due path with its date', async () => {
    const props = mkProps();
    props.onAddDue.mockResolvedValue({ id: 'd1' });
    render(<VoiceInputSheet {...props} />);
    await say('明天下午3点开会，买鱼油');
    await screen.findByText('开会', { selector: 'p' });
    fireEvent.click(screen.getByText(/chatbot.confirmAll/));
    await waitFor(() => expect(props.onAddDue).toHaveBeenCalledTimes(1));
    expect(props.onAddDue).toHaveBeenCalledWith('开会', '2026-12-13T15:00', undefined);
  });

  it('the pinned demo day is measured from its own noon, not the real clock', async () => {
    auth.isDemo = true; // real clock is 2026-12-12; the demo day is 2026-04-08
    const props = { ...mkProps(), selectedDate: '2026-04-08' };
    props.onAddTodo.mockResolvedValue({ id: 't' });
    render(<VoiceInputSheet {...props} />);
    await say('刚写了一小时报告');
    await screen.findByText('写报告', { selector: 'p' });
    fireEvent.click(screen.getByText(/chatbot.confirmAdd/));
    await waitFor(() => expect(props.onAddTodo).toHaveBeenCalledTimes(1));
    expect(props.onAddTodo.mock.calls[0][2]).toMatchObject({
      is_completed: true,
      timer_started_at: new Date(2026, 3, 8, 11, 0).toISOString(),
      timer_ended_at: new Date(2026, 3, 8, 12, 0).toISOString(),
    });
    expect(props.onAddMoment).not.toHaveBeenCalled();
  });

  it('a plain single item, a question and an edit still go to smart-input', async () => {
    const props = mkProps();
    invoke.mockResolvedValue({ data: { _action: 'classify', type: 'plan', title: 'x', tags: [] }, error: null });
    render(<VoiceInputSheet {...props} />);
    await say('buy fish oil');
    await say('what did I do today?');
    await say('move the meeting to 5pm');
    await waitFor(() => expect(invoke).toHaveBeenCalledTimes(3));
  });

  it('demo mode parses locally for everything, even a plain item', async () => {
    auth.isDemo = true;
    const props = mkProps();
    render(<VoiceInputSheet {...props} />);
    await say('buy fish oil');
    await screen.findByText('buy fish oil', { selector: 'p' });
    expect(invoke).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------- timeline

function todoFrom(title: string, segment: string, o: AddTodoOptions | undefined): Todo {
  // what useTodos.addTodo stores (optimistic row), plus the created_at it stamps
  return {
    id: title, title, date: TODAY, time_segment: segment as Todo['time_segment'],
    progress: o?.progress ?? (o?.is_completed ? 100 : 0), is_completed: o?.is_completed === true,
    due_date: null, sort_order: 0, created_at: NOW.toISOString(), updated_at: NOW.toISOString(),
    timer_started_at: o?.timer_started_at ?? null, timer_ended_at: o?.timer_ended_at ?? null,
    timer_seconds: o?.timer_seconds ?? 0, tags: [],
    plan_started_at: o?.plan_started_at ?? null, plan_ended_at: o?.plan_ended_at ?? null,
  };
}

describe('spoken items land on the Plan timeline', () => {
  it('a done item shows at the spoken past time, completed; a to-do shows at its planned slot', async () => {
    auth.isDemo = false;
    invoke.mockReset();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    Element.prototype.scrollTo = vi.fn();
    const props = mkProps();
    props.onAddTodo.mockResolvedValue({ id: 't' });
    render(<VoiceInputSheet {...props} />);
    await say('done two hours ago, wrote the report, meeting at 4pm for an hour');
    await screen.findByText('wrote the report', { selector: 'p' });
    fireEvent.click(screen.getByText(/chatbot.confirmAll/));
    await waitFor(() => expect(props.onAddTodo).toHaveBeenCalledTimes(2));
    vi.useRealTimers();

    const todos = props.onAddTodo.mock.calls.map(c => todoFrom(c[0], c[1], c[2]));
    const blocks = buildPlanBlocks(todos, [], [], undefined, undefined, undefined, TODAY);
    const report = blocks.find(b => b.id === 'wrote the report');
    const meeting = blocks.find(b => b.id === 'meeting');
    expect(report).toBeTruthy();
    expect(report!.isCompleted).toBe(true);
    expect(report!.startMin).toBe(12 * 60 + 30); // two hours before 14:30, not "now"
    expect(report!.endMin).toBe(13 * 60);
    expect(meeting).toBeTruthy();
    expect(meeting!.isCompleted).toBeFalsy();
    expect(meeting!.startMin).toBe(16 * 60);
    expect(meeting!.endMin).toBe(17 * 60);
  });
});
