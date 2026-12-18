import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { loadStartNotes } from '@/hooks/useStickyNotes';

export interface TopStickyNote {
  id: string;
  category: string;
  title: string;
  items: { id: string; text: string; done: boolean }[];
}

/**
 * The note at the top of the user's Notes (same order as the Notes page), for
 * the small sticky on Day. Read-only and deliberately narrow: one note row and
 * its text lines, never images or links. Signed out / demo it reads the same
 * local copy the Notes page uses (the demo's sample notes until edited). Day
 * remounts when Notes closes, so edits made there show on return.
 */
export function useTopStickyNote(): { note: TopStickyNote | null; ready: boolean } {
  const { user, isDemo, authReady } = useAuth();
  const userId = user?.id;
  const [state, setState] = useState<{ note: TopStickyNote | null; ready: boolean }>({ note: null, ready: false });

  useEffect(() => {
    if (!authReady) return;
    let cancelled = false;

    if (!userId || isDemo) {
      const first = loadStartNotes(isDemo)[0];
      setState({
        note: first ? { id: first.id, category: first.category, title: first.title, items: first.items.map(({ id, text, done }) => ({ id, text, done })) } : null,
        ready: true,
      });
      return;
    }

    void (async () => {
      try {
        const { data: rows, error } = await supabase
          .from('sticky_notes')
          .select('id, category, title')
          .eq('user_id', userId)
          .order('sort_order', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(1);
        if (error) throw error;
        const top = rows?.[0];
        if (!top) { if (!cancelled) setState({ note: null, ready: true }); return; }
        const { data: items, error: itemsError } = await supabase
          .from('sticky_note_items')
          .select('id, text, done')
          .eq('user_id', userId)
          .eq('note_id', top.id)
          .order('sort_order', { ascending: true });
        if (itemsError) throw itemsError;
        if (!cancelled) setState({ note: { id: top.id, category: top.category || 'reminder', title: top.title, items: items ?? [] }, ready: true });
      } catch (error) {
        console.error('Failed to load the top sticky note:', error);
        if (!cancelled) setState({ note: null, ready: true });
      }
    })();

    return () => { cancelled = true; };
  }, [authReady, isDemo, userId]);

  return state;
}
