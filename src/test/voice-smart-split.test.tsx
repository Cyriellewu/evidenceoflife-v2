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
const searchPlaces = vi.fn();
vi.mock('@/lib/geoClient', () => ({ searchPlaces: (...a: unknown[]) => searchPlaces(...a) }));

import { VoiceInputSheet } from '@/components/VoiceInputSheet';
import { itemsFromSmartInput, shouldAskServerFirst, buildVocabulary, detailWithPlace } from '@/lib/voiceSmartSplit';
import { mapAssistantItem } from '@/lib/assistantActions';
import { parseVoicePlan } from '@/lib/voicePlan';

// Saturday 2026-12-12 14:30 local (synthetic)
const NOW = new Date(2026, 11, 12, 14, 30, 0);
const TODAY = '2026-12-12';

const SERVER_ITEMS = [
  { type: 'recap', title: '健身', details: '练腿和跑步', place_name: 'NYSC 96街', date: TODAY, start_time: '09:00', end_time: '10:30', tags: ['fitness'] },
  { type: 'recap', title: '吃午饭', place_name: "Joe's Pizza", date: TODAY, start_time: '12:00', duration_minutes: 45, tags: [] },
  { type: 'plan', title: '准备 DoorDash 面试', details: '复习 system design', place_name: 'Columbia library', date: '2026-12-13', start_time: '15:00', tags: [] },
];

describe('itemsFromSmartInput', () => {
  it('maps a multi-item reply, keeping details and place, and turns a later day into a due item', () => {
    const { items, multi } = itemsFromSmartInput({ _action: 'classify', ...SERVER_ITEMS[0], items: SERVER_ITEMS }, TODAY);
    expect(multi).toBe(true);
    expect(items).toHaveLength(3);
    expect(items[0]).toMatchObject({ type: 'recap', title: '健身', details: '练腿和跑步', place_name: 'NYSC 96街', start_time: '09:00', end_time: '10:30' });
    expect(items[1]).toMatchObject({ type: 'recap', place_name: "Joe's Pizza", duration_minutes: 45 });
    expect(items[2]).toMatchObject({ type: 'due', title: '准备 DoorDash 面试', due_date: '2026-12-13T15:00', place_name: 'Columbia library' });
  });

  it('still accepts the old single-item shape', () => {
    const { items, multi } = itemsFromSmartInput({ _action: 'classify', type: 'plan', title: '买鱼油', tags: [] }, TODAY);
    expect(multi).toBe(false);
    expect(items).toEqual([{ type: 'plan', title: '买鱼油', tags: [] }]);
  });

  it('drops malformed items and bad times', () => {
    const { items } = itemsFromSmartInput({ items: [{ type: 'plan' }, null, { type: 'x', title: 'ok', start_time: '25:99', tags: [] }] }, TODAY);
    expect(items).toEqual([{ type: 'plan', title: 'ok', tags: [] }]);
  });
});

describe('routing rule', () => {
  it('long or multi-clause text goes to the server first; short single clauses and the demo do not', () => {
    expect(shouldAskServerFirst('明天上午去 NYSC 健身，下午准备 DoorDash 面试', false)).toBe(true);
    expect(shouldAskServerFirst('买鱼油，交电费', false)).toBe(true);
    expect(shouldAskServerFirst('I went to the gym this morning and then had lunch with Amy', false)).toBe(true);
    expect(shouldAskServerFirst('meeting at 4pm', false)).toBe(false);
    expect(shouldAskServerFirst('下午四点开会。', false)).toBe(false);
    expect(shouldAskServerFirst('明天上午去 NYSC 健身，下午准备 DoorDash 面试', true)).toBe(false);
  });

  it('vocabulary is de-duplicated and capped at 60', () => {
    const v = buildVocabulary(['DoorDash 面试', 'doordash 面试', '', null, ...Array.from({ length: 100 }, (_, i) => `t${i}`)]);
    expect(v[0]).toBe('DoorDash 面试');
    expect(v).toHaveLength(60);
  });
});

describe('place on the write', () => {
  it('a recap with a resolved place becomes a located, timed Recap moment', () => {
    const a = mapAssistantItem(
      { type: 'recap', title: '健身', tags: [], start_time: '09:00', end_time: '10:30' },
      { text: '健身', selectedDate: TODAY, nowMs: NOW.getTime(), location: { name: 'NYSC', lat: 40.79, lng: -73.97, category: 'other' } },
    );
    expect(a).toEqual({
      kind: 'moment', text: '健身', emoji: undefined, tags: [],
      location: { name: 'NYSC', lat: 40.79, lng: -73.97, category: 'other' },
      timer_started_at: new Date(2026, 11, 12, 9, 0).toISOString(),
      timer_ended_at: new Date(2026, 11, 12, 10, 30).toISOString(),
      timer_seconds: 5400,
    });
  });

  it('an unresolved place stays in the note', () => {
    expect(detailWithPlace('练腿', 'NYSC 96街', false)).toBe('练腿\n📍 NYSC 96街');
    expect(detailWithPlace('练腿', 'NYSC 96街', true)).toBe('练腿');
  });
});

describe('local parser', () => {
  it('splits tomorrow morning / afternoon / evening into three items, all for tomorrow', () => {
    const items = parseVoicePlan('明天上午去 NYSC 健身，下午准备 DoorDash 面试，晚上和朋友吃饭', { now: NOW, selectedDate: TODAY });
    expect(items.map(i => i.title)).toEqual(['去 NYSC 健身', '准备 DoorDash 面试', '和朋友吃饭']);
    expect(items.map(i => i.type)).toEqual(['due', 'due', 'due']);
    expect(items.map(i => i.due_date)).toEqual(['2026-12-13T09:00', '2026-12-13T14:00', '2026-12-13T19:00']);
  });

  it('a clause with no time cue after "tomorrow" is not carried over', () => {
    const items = parseVoicePlan('明天下午3点开会，买鱼油', { now: NOW, selectedDate: TODAY });
    expect(items.map(i => i.type)).toEqual(['due', 'plan']);
  });
});

// ------------------------------------------------------------------ sheet

const mkProps = () => ({
  open: true,
  onOpenChange: vi.fn(),
  selectedDate: TODAY,
  onAddMoment: vi.fn().mockResolvedValue({ id: 'm1' }),
  onAddTodo: vi.fn().mockResolvedValue({ id: 't1' }),
  onAddDue: vi.fn().mockResolvedValue({ id: 'd1' }),
  onDeleteMoment: vi.fn(),
  onDeleteTodo: vi.fn(),
  onDeleteDue: vi.fn(),
  vocabulary: ['DoorDash 面试', 'NYSC'],
});

async function say(text: string) {
  const input = screen.getByPlaceholderText('chatbot.typePlaceholder');
  await act(async () => {
    fireEvent.change(input, { target: { value: text } });
    fireEvent.keyDown(input, { key: 'Enter' });
  });
}

const DAY_TEXT = '我今天9点去了 NYSC 96街健身练腿和跑步，12点去 Joe\'s Pizza 吃午饭，明天下午3点去 Columbia library 准备多站面试';

describe('voice sheet with multi-item smart-input', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    Element.prototype.scrollTo = vi.fn();
    invoke.mockReset();
    searchPlaces.mockReset();
    auth.isDemo = false;
  });
  afterEach(() => { vi.useRealTimers(); });

  it('sends a long passage to smart-input first with the vocabulary, shows each item with details and place, and writes on confirm', async () => {
    invoke.mockResolvedValue({ data: { _action: 'classify', ...SERVER_ITEMS[0], items: SERVER_ITEMS }, error: null });
    searchPlaces.mockImplementation(async ({ q }: { q: string }) =>
      q.startsWith('NYSC') ? [{ name: 'New York Sports Club', lat: 40.794, lng: -73.972, category: 'other' }] : []);
    const props = mkProps();
    render(<VoiceInputSheet {...props} />);
    await say(DAY_TEXT);

    await screen.findByText('健身', { selector: 'p' });
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke.mock.calls[0][1].body.vocabulary).toEqual(['DoorDash 面试', 'NYSC']);
    expect(screen.getByText('练腿和跑步')).toBeTruthy();
    expect(screen.getByText('复习 system design')).toBeTruthy();
    expect(screen.getByText('准备 DoorDash 面试', { selector: 'p' })).toBeTruthy();
    await screen.findByText('New York Sports Club');
    await waitFor(() => expect(screen.getByText("Joe's Pizza")).toBeTruthy());
    expect(screen.getByText('Columbia library')).toBeTruthy();
    // only recap items are looked up; nothing written yet
    expect(searchPlaces).toHaveBeenCalledTimes(2);
    expect(props.onAddMoment).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText(/chatbot.confirmAll/));
    await waitFor(() => expect(props.onAddDue).toHaveBeenCalledTimes(1));
    expect(props.onAddMoment).toHaveBeenCalledTimes(1);
    expect(props.onAddMoment.mock.calls[0][0]).toMatchObject({
      text: '健身\n---DETAIL---\n练腿和跑步',
      location: { name: 'New York Sports Club', lat: 40.794, lng: -73.972, category: 'other' },
      timer_started_at: new Date(2026, 11, 12, 9, 0).toISOString(),
      timer_ended_at: new Date(2026, 11, 12, 10, 30).toISOString(),
      timer_seconds: 5400,
    });
    // place not found: a done block, with the place kept in its note
    expect(props.onAddTodo).toHaveBeenCalledTimes(1);
    expect(props.onAddTodo.mock.calls[0][0]).toBe("吃午饭\n---DETAIL---\n📍 Joe's Pizza");
    expect(props.onAddTodo.mock.calls[0][2]).toMatchObject({ is_completed: true, timer_seconds: 2700 });
    expect(props.onAddDue).toHaveBeenCalledWith('准备 DoorDash 面试\n---DETAIL---\n复习 system design\n📍 Columbia library', '2026-12-13T15:00', undefined);
  });

  it('falls back to the local parse when smart-input errors', async () => {
    invoke.mockResolvedValue({ data: null, error: new Error('boom') });
    render(<VoiceInputSheet {...mkProps()} />);
    await say('明天上午去 NYSC 健身，下午准备 DoorDash 面试，晚上和朋友吃饭');
    await screen.findByText('去 NYSC 健身', { selector: 'p' });
    expect(screen.getByText('准备 DoorDash 面试', { selector: 'p' })).toBeTruthy();
    expect(screen.getByText('和朋友吃饭', { selector: 'p' })).toBeTruthy();
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it('prefers the local split when an older smart-input answers a long passage with one item', async () => {
    invoke.mockResolvedValue({ data: { _action: 'classify', type: 'plan', title: '健身', tags: [] }, error: null });
    render(<VoiceInputSheet {...mkProps()} />);
    await say('明天上午去 NYSC 健身，下午准备 DoorDash 面试，晚上和朋友吃饭');
    await screen.findByText('和朋友吃饭', { selector: 'p' });
    expect(screen.getAllByRole('button', { name: 'Remove' })).toHaveLength(3);
  });

  it('the demo stays local for a long passage and never looks places up', async () => {
    auth.isDemo = true;
    render(<VoiceInputSheet {...mkProps()} />);
    await say('明天上午去 NYSC 健身，下午准备 DoorDash 面试，晚上和朋友吃饭');
    await screen.findByText('和朋友吃饭', { selector: 'p' });
    expect(invoke).not.toHaveBeenCalled();
    expect(searchPlaces).not.toHaveBeenCalled();
  });
});

// ------------------------------------------------------- dictation language

describe('voice sheet dictation language', () => {
  const langs: string[] = [];
  class FakeRecognition {
    lang = '';
    continuous = false;
    interimResults = false;
    onresult = null;
    onend = null;
    onerror = null;
    start() { langs.push(this.lang); }
    stop() {}
    abort() {}
  }

  beforeEach(() => {
    langs.length = 0;
    localStorage.clear();
    Element.prototype.scrollTo = vi.fn();
    (window as unknown as { webkitSpeechRecognition: unknown }).webkitSpeechRecognition = FakeRecognition;
    auth.isDemo = false;
  });
  afterEach(() => {
    delete (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;
  });

  it('listens in the saved composer language and the toggle switches and saves it', async () => {
    localStorage.setItem('eol-dictation-lang', 'en-US');
    render(<VoiceInputSheet {...mkProps()} />);
    await waitFor(() => expect(langs).toEqual(['en-US']));
    const toggle = screen.getByTestId('voice-sheet-dictation-lang');
    expect(toggle.textContent).toBe('English');

    fireEvent.click(toggle);
    expect(toggle.textContent).toBe('中文');
    expect(localStorage.getItem('eol-dictation-lang')).toBe('zh-CN');
    // it was listening, so it restarts in the new language
    expect(langs).toEqual(['en-US', 'zh-CN']);
  });
});
