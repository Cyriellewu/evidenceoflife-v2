import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import type { Json } from '@/integrations/supabase/types';
import {
  addCategory,
  categoriesKey,
  cycleCategoryColor,
  fromRemoteCategories,
  isMissingTableError,
  loadCategories,
  mergeCategories,
  removeCategory,
  renameCategory,
  saveCategories,
  toRemoteCategories,
  type NoteCategory,
} from '@/lib/noteCategories';
import { moveItem } from '@/lib/reorder';

export const CATEGORY_SYNC_DEBOUNCE_MS = 800;

/**
 * The user's note categories. localStorage is the offline cache and first paint;
 * signed-in non-demo users also sync to one `note_categories` row. Demo, signed
 * out, or a database without the table (migration not applied yet) stay local
 * only, silently.
 */
export function useNoteCategories() {
  const { user, isDemo, authReady } = useAuth();
  const userId = user?.id ?? null;
  const key = categoriesKey(userId);
  const [state, setState] = useState(() => ({ key, list: loadCategories(userId) }));
  // Which user's first sync finished, and the JSON last known to be in the database.
  const sync = useRef<{ userId: string | null; json: string | null }>({ userId: null, json: null });
  const listRef = useRef(state.list);
  listRef.current = state.list;
  const syncEnabled = authReady && !!userId && !isDemo;

  // The account changed (sign-in finishing, demo entered): load that user's list.
  // State carries its own key so a stale list is never written under the new one.
  if (state.key !== key) setState({ key, list: loadCategories(userId) });

  useEffect(() => {
    saveCategories(state.key, state.list);
  }, [state]);

  // First sync after sign-in: pull, merge, and upload if the database lacks anything.
  useEffect(() => {
    sync.current = { userId: null, json: null };
    if (!syncEnabled || !userId) return;
    let cancelled = false;
    void (async () => {
      try {
        const { data, error } = await supabase
          .from('note_categories')
          .select('categories')
          .eq('user_id', userId)
          .maybeSingle();
        if (cancelled || error) return; // missing table or transient error: stay local
        const remote = data ? fromRemoteCategories(data.categories) : null;
        const merged = remote ? mergeCategories(remote, listRef.current) : listRef.current;
        if (JSON.stringify(merged) !== JSON.stringify(listRef.current)) {
          setState(prev => ({ ...prev, list: mergeCategories(remote ?? [], prev.list) }));
        }
        const remoteJson = remote ? JSON.stringify(toRemoteCategories(remote)) : null;
        sync.current = { userId, json: remoteJson };
        if (remoteJson !== JSON.stringify(toRemoteCategories(merged))) {
          await upload(userId, merged);
        }
      } catch {
        /* offline or unavailable: local only */
      }
    })();

    async function upload(uid: string, list: NoteCategory[]) {
      const json = JSON.stringify(toRemoteCategories(list));
      const { error } = await supabase
        .from('note_categories')
        .upsert({ user_id: uid, categories: toRemoteCategories(list) as unknown as Json }, { onConflict: 'user_id' });
      if (cancelled) return;
      if (!error) sync.current = { userId: uid, json };
      else if (isMissingTableError(error)) sync.current = { userId: null, json: null };
    }
    return () => { cancelled = true; };
  }, [syncEnabled, userId]);

  // Debounced write-through on every change (create, rename, recolour, reorder, delete).
  useEffect(() => {
    if (!syncEnabled || !userId || state.key !== key) return;
    const timer = setTimeout(async () => {
      if (sync.current.userId !== userId) return; // first sync has not completed
      const rows = toRemoteCategories(state.list);
      const json = JSON.stringify(rows);
      if (json === sync.current.json) return;
      try {
        const { error } = await supabase
          .from('note_categories')
          .upsert({ user_id: userId, categories: rows as unknown as Json }, { onConflict: 'user_id' });
        if (!error) sync.current = { userId, json };
        else if (isMissingTableError(error)) sync.current = { userId: null, json: null };
      } catch {
        /* offline: the local cache keeps it, the next change retries */
      }
    }, CATEGORY_SYNC_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [state, syncEnabled, userId, key]);

  const update = useCallback((fn: (list: NoteCategory[]) => NoteCategory[]) => {
    setState(prev => ({ ...prev, list: fn(prev.list) }));
  }, []);

  return {
    categories: state.list,
    add: useCallback((id: string, name: string) => update(l => addCategory(l, id, name)), [update]),
    rename: useCallback((id: string, name: string) => update(l => renameCategory(l, id, name)), [update]),
    remove: useCallback((id: string) => update(l => removeCategory(l, id)), [update]),
    cycleColor: useCallback((id: string) => update(l => cycleCategoryColor(l, id)), [update]),
    move: useCallback((from: number, to: number) => update(l => moveItem(l, from, to)), [update]),
  };
}
