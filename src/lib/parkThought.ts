import { supabase } from '@/integrations/supabase/client';
import { loadStartNotes, saveLocalNotes, type StickyNote } from '@/hooks/useStickyNotes';
import { isDemoNoteId } from '@/lib/demoNotes';
import { loadCategories, UNSORTED_ID } from '@/lib/noteCategories';

/**
 * "Park a thought" (CBT distractibility delay): a stray thought mid-task goes
 * to one note in Notes, "先放着 / Later", so it is out of the head without
 * joining the todo list (todos carry forward and would clutter it).
 *
 * Deliberately narrow: never mounts useStickyNotes (that loads every item,
 * images included). Cloud: two tiny reads (the note id; a head count) and two
 * inserts with client ids. Signed out / demo: the same local copy the Notes
 * page reads.
 */
export const LATER_NOTE_TITLES = { zh: '先放着', en: 'Later' } as const;
const TITLES: string[] = [LATER_NOTE_TITLES.zh, LATER_NOTE_TITLES.en];
/** A new "Later" note goes in the user's first Notes tab, the one Notes opens on (a local read). */
const firstCategory = (userId?: string | null) => loadCategories(userId)[0]?.id ?? UNSORTED_ID;

export interface ParkedThought {
  noteId: string;
  itemId: string;
  /** The "Later" note did not exist and was made for this thought. */
  createdNote: boolean;
}

interface ParkOptions {
  userId?: string | null;
  isDemo: boolean;
  lang: 'zh' | 'en';
}

const isLocal = ({ userId, isDemo }: Pick<ParkOptions, 'userId' | 'isDemo'>) => !userId || isDemo;

/** The visitor's own notes (the demo's synthetic samples are never stored). */
function ownLocalNotes(isDemo: boolean): StickyNote[] {
  const notes = loadStartNotes(isDemo);
  return isDemo ? notes.filter(n => !isDemoNoteId(n.id)) : notes;
}

export async function parkThought(text: string, opts: ParkOptions): Promise<ParkedThought | null> {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const itemId = crypto.randomUUID();
  const title = LATER_NOTE_TITLES[opts.lang];

  if (isLocal(opts)) {
    const notes = ownLocalNotes(opts.isDemo);
    let note = notes.find(n => TITLES.includes(n.title));
    const createdNote = !note;
    if (!note) {
      note = { id: crypto.randomUUID(), category: firstCategory(opts.userId), title, items: [], created_at: new Date().toISOString() };
      notes.unshift(note);
    }
    note.items.push({ id: itemId, text: trimmed, done: false, links: [], images: [] });
    saveLocalNotes(notes);
    return { noteId: note.id, itemId, createdNote };
  }

  const userId = opts.userId as string;
  const { data: found, error: findError } = await supabase
    .from('sticky_notes')
    .select('id')
    .eq('user_id', userId)
    .in('title', TITLES)
    .order('created_at', { ascending: true })
    .limit(1);
  if (findError) throw findError;

  let noteId = found?.[0]?.id as string | undefined;
  const createdNote = !noteId;
  let itemSortOrder = 0;
  if (!noteId) {
    // New notes go to the top of Notes, like addNote (sort_order descending).
    const { data: top, error: topError } = await supabase
      .from('sticky_notes')
      .select('sort_order')
      .eq('user_id', userId)
      .order('sort_order', { ascending: false })
      .limit(1);
    if (topError) throw topError;
    noteId = crypto.randomUUID();
    const { error: noteError } = await supabase
      .from('sticky_notes')
      .insert({ id: noteId, user_id: userId, category: firstCategory(userId), title, sort_order: (top?.[0]?.sort_order ?? 0) + 1 });
    if (noteError) throw noteError;
  } else {
    const { count, error: countError } = await supabase
      .from('sticky_note_items')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('note_id', noteId);
    if (countError) throw countError;
    itemSortOrder = count ?? 0;
  }

  const { error: itemError } = await supabase
    .from('sticky_note_items')
    .insert({ id: itemId, note_id: noteId, user_id: userId, text: trimmed, done: false, sort_order: itemSortOrder, links: [], images: [] });
  if (itemError) {
    if (createdNote) await supabase.from('sticky_notes').delete().eq('id', noteId).eq('user_id', userId);
    throw itemError;
  }
  return { noteId, itemId, createdNote };
}

/** Undo: drop the parked line, and the "Later" note too if this thought made it. */
export async function unparkThought(parked: ParkedThought, opts: Pick<ParkOptions, 'userId' | 'isDemo'>): Promise<void> {
  if (isLocal(opts)) {
    const notes = ownLocalNotes(opts.isDemo)
      .map(n => (n.id === parked.noteId ? { ...n, items: n.items.filter(i => i.id !== parked.itemId) } : n))
      .filter(n => !(parked.createdNote && n.id === parked.noteId && n.items.length === 0));
    saveLocalNotes(notes);
    return;
  }
  const userId = opts.userId as string;
  if (parked.createdNote) {
    // Items cascade with the note.
    await supabase.from('sticky_notes').delete().eq('id', parked.noteId).eq('user_id', userId);
    return;
  }
  await supabase.from('sticky_note_items').delete().eq('id', parked.itemId).eq('user_id', userId);
}
