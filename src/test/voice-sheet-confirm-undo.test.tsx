import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import type { ReactNode } from 'react';

const invoke = vi.fn();
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: (...a: unknown[]) => invoke(...a) } } }));
vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en', t: (k: string) => k }) }));
const auth = { isDemo: false };
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => auth }));
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
const undoToasts: { onUndo: () => void; description: ReactNode }[] = [];
vi.mock('@/lib/undoToast', () => ({ showUndoToast: (o: { onUndo: () => void; description: ReactNode }) => { undoToasts.push(o); return () => {}; } }));
vi.mock('@/components/ui/drawer', () => ({
  Drawer: ({ children, open }: { children: ReactNode; open: boolean }) => (open ? <div>{children}</div> : null),
  DrawerContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DrawerTitle: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

import { VoiceInputSheet } from '@/components/VoiceInputSheet';

const mkProps = () => ({
  open: true,
  onOpenChange: vi.fn(),
  selectedDate: '2026-12-12',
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

describe('VoiceInputSheet confirm and undo', () => {
  beforeEach(() => {
    Element.prototype.scrollTo = vi.fn();
    invoke.mockReset();
    undoToasts.length = 0;
    auth.isDemo = false;
  });

  it('writes nothing until Confirm, then Undo deletes what was created', async () => {
    const props = mkProps();
    let n = 0;
    props.onAddTodo.mockImplementation(async () => ({ id: `t${++n}` }));
    invoke.mockResolvedValue({ data: { _action: 'classify', type: 'plan', title: '买鱼油', tags: [], time_segment: 'anytime' }, error: null });
    render(<VoiceInputSheet {...props} />);
    await say('买鱼油');
    await screen.findByText('买鱼油', { selector: 'p' });
    expect(props.onAddTodo).not.toHaveBeenCalled();
    expect(props.onAddMoment).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText(/chatbot.confirmAdd/));
    await waitFor(() => expect(props.onAddTodo).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(undoToasts).toHaveLength(1));
    await act(async () => { undoToasts[0].onUndo(); });
    expect(props.onDeleteTodo).toHaveBeenCalledWith('t1');
  });

  it('Confirm all creates N items with a single undo that deletes all of them', async () => {
    const props = mkProps();
    let n = 0;
    props.onAddTodo.mockImplementation(async () => ({ id: `t${++n}` }));
    invoke
      .mockResolvedValueOnce({ data: { _action: 'classify', type: 'plan', title: 'one', tags: [] }, error: null })
      .mockResolvedValueOnce({ data: { _action: 'classify', type: 'plan', title: 'two', tags: [] }, error: null })
      .mockResolvedValueOnce({ data: { _action: 'classify', type: 'recap', title: 'walk', tags: [] }, error: null });
    render(<VoiceInputSheet {...props} />);
    await say('one'); await say('two'); await say('walk');
    await screen.findByText(/chatbot.confirmAll/);
    expect(props.onAddTodo).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText(/chatbot.confirmAll/));
    await waitFor(() => expect(undoToasts).toHaveLength(1));
    expect(props.onAddTodo).toHaveBeenCalledTimes(2);
    expect(props.onAddMoment).toHaveBeenCalledTimes(1);

    await act(async () => { undoToasts[0].onUndo(); });
    expect(props.onDeleteTodo).toHaveBeenCalledTimes(2);
    expect(props.onDeleteMoment).toHaveBeenCalledWith('m1');
  });

  it('demo mode parses locally and never calls the edge function', async () => {
    auth.isDemo = true;
    const props = mkProps();
    render(<VoiceInputSheet {...props} />);
    await say('刚写了两小时报告，明天下午3点开会，买鱼油');
    await screen.findByText('开会', { selector: 'p' });
    expect(screen.getByText('买鱼油', { selector: 'p' })).toBeTruthy();
    expect(invoke).not.toHaveBeenCalled();
    expect(props.onAddTodo).not.toHaveBeenCalled();
  });
});
