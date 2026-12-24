import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { mock } = vi.hoisted(() => ({ mock: { current: null as null | ReturnType<typeof import('./helpers/supabaseMock')['createSupabaseMock']> } }));
vi.mock('@/integrations/supabase/client', async () => {
  const { createSupabaseMock } = await import('./helpers/supabaseMock');
  mock.current = createSupabaseMock();
  return { supabase: mock.current.supabase };
});

import { LATER_NOTE_TITLES, parkThought, unparkThought } from '@/lib/parkThought';
import { loadStartNotes } from '@/hooks/useStickyNotes';

const KEY = 'sticky-notes-v2';
const stored = () => JSON.parse(localStorage.getItem(KEY) || '[]') as { id: string; title: string; items: { text: string }[] }[];

beforeEach(() => { localStorage.clear(); mock.current!.reset(); mock.current!.setResolver(() => undefined); });
afterEach(() => { localStorage.clear(); });

describe('parkThought in demo mode (local copy)', () => {
  it('creates the "Later" note once, then appends to it', async () => {
    const first = await parkThought('  Call the bank  ', { isDemo: true, lang: 'en' });
    expect(first?.createdNote).toBe(true);
    const second = await parkThought('Buy stamps', { isDemo: true, lang: 'zh' });
    expect(second?.createdNote).toBe(false);
    expect(second?.noteId).toBe(first?.noteId);

    const later = stored().filter(n => n.title === LATER_NOTE_TITLES.en || n.title === LATER_NOTE_TITLES.zh);
    expect(later).toHaveLength(1);
    expect(later[0].title).toBe('Later');
    expect(later[0].items.map(i => i.text)).toEqual(['Call the bank', 'Buy stamps']);
    // Nothing went to the backend.
    expect(mock.current!.calls).toHaveLength(0);
  });

  it('never stores the synthetic demo notes, and the Notes page reads the parked note', async () => {
    await parkThought('Idea', { isDemo: true, lang: 'zh' });
    expect(stored().some(n => n.id.startsWith('demo-note-'))).toBe(false);
    const notes = loadStartNotes(true);
    expect(notes[0].title).toBe('先放着');
    expect(notes[0].items[0].text).toBe('Idea');
  });

  it('ignores blank text', async () => {
    expect(await parkThought('   ', { isDemo: true, lang: 'en' })).toBeNull();
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('undo removes the line, and the note it created', async () => {
    const a = await parkThought('One', { isDemo: true, lang: 'en' });
    const b = await parkThought('Two', { isDemo: true, lang: 'en' });
    await unparkThought(b!, { isDemo: true });
    expect(stored().find(n => n.title === 'Later')?.items.map(i => i.text)).toEqual(['One']);
    await unparkThought(a!, { isDemo: true });
    expect(stored().find(n => n.title === 'Later')).toBeUndefined();
  });

  it('puts a new note in the first Notes tab', async () => {
    localStorage.setItem('sticky-tabs-v1', JSON.stringify([{ id: 'ideas', name: 'Ideas', colorIndex: 0 }, { id: 'free-time', name: 'Free', colorIndex: 1 }]));
    await parkThought('Tab check', { isDemo: true, lang: 'en' });
    expect((stored()[0] as unknown as { category: string }).category).toBe('ideas');
  });

  it('signed out uses the same local copy', async () => {
    await parkThought('Offline thought', { userId: null, isDemo: false, lang: 'en' });
    expect(stored()[0].items[0].text).toBe('Offline thought');
    expect(mock.current!.calls).toHaveLength(0);
  });
});

describe('parkThought signed in (narrow queries)', () => {
  it('appends to an existing "Later" note with id-only reads and never touches images', async () => {
    mock.current!.setResolver(call => {
      if (call.table === 'sticky_notes' && call.ops.some(o => o.method === 'select')) return { data: [{ id: 'note-later' }], error: null };
      if (call.table === 'sticky_note_items' && call.ops.some(o => o.method === 'select')) return { data: null, count: 2, error: null } as never;
      return undefined;
    });
    const parked = await parkThought('Read that article', { userId: 'u1', isDemo: false, lang: 'en' });
    expect(parked).toMatchObject({ noteId: 'note-later', createdNote: false });

    const m = mock.current!;
    expect(m.selectArgs()).toEqual(['id', 'id']);
    expect(m.selectArgs().some(s => s.includes('*') || s.includes('images'))).toBe(false);
    const [insertCall] = m.callsWith('sticky_note_items', 'insert');
    expect(m.argsOf(insertCall, 'insert')?.[0]).toMatchObject({ note_id: 'note-later', user_id: 'u1', text: 'Read that article', sort_order: 2, images: [], links: [] });
    expect(m.callsWith('sticky_notes', 'insert')).toHaveLength(0);
    // The head count asks for no rows.
    const countCall = m.calls.find(c => c.table === 'sticky_note_items' && c.ops.some(o => o.method === 'select'))!;
    expect(m.argsOf(countCall, 'select')?.[1]).toEqual({ count: 'exact', head: true });
  });

  it('creates the note at the top when there is none', async () => {
    mock.current!.setResolver(call => {
      const selectArg = call.ops.find(o => o.method === 'select')?.args[0];
      if (call.table === 'sticky_notes' && selectArg === 'id') return { data: [], error: null };
      if (call.table === 'sticky_notes' && selectArg === 'sort_order') return { data: [{ sort_order: 7 }], error: null };
      return undefined;
    });
    const parked = await parkThought('New idea', { userId: 'u1', isDemo: false, lang: 'zh' });
    expect(parked?.createdNote).toBe(true);
    const m = mock.current!;
    expect(m.selectArgs()).toEqual(['id', 'sort_order']);
    const [noteInsert] = m.callsWith('sticky_notes', 'insert');
    expect(m.argsOf(noteInsert, 'insert')?.[0]).toMatchObject({ user_id: 'u1', title: '先放着', category: 'free-time', sort_order: 8 });
    const [itemInsert] = m.callsWith('sticky_note_items', 'insert');
    expect(m.argsOf(itemInsert, 'insert')?.[0]).toMatchObject({ note_id: parked!.noteId, sort_order: 0 });
  });

  it('undo deletes only the parked row, scoped to the user', async () => {
    await unparkThought({ noteId: 'n', itemId: 'i', createdNote: false }, { userId: 'u1', isDemo: false });
    const m = mock.current!;
    const [del] = m.callsWith('sticky_note_items', 'delete');
    expect(del.ops.filter(o => o.method === 'eq').map(o => o.args)).toEqual([['id', 'i'], ['user_id', 'u1']]);
    expect(m.callsWith('sticky_notes', 'delete')).toHaveLength(0);
  });
});
