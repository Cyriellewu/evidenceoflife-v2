import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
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
import { withExclusiveWrite } from '@/lib/writeSafety';

export const CATEGORY_SYNC_DEBOUNCE_MS = 800;

/** Set on every local change, cleared once the database has it: while set, local wins the next first sync. */
export const categoriesDirtyKey = (userId: string) => `sticky-tabs-dirty:${userId}`;
/** Set after this device's first successful sync: from then on the database is authoritative (unless dirty). */
export const categoriesSyncedKey = (userId: string) => `sticky-tabs-synced:${userId}`;

function readFlag(key: string): boolean {
  try { return localStorage.getItem(key) === '1'; } catch { return false; }
}
function writeFlag(key: string, on: boolean): void {
  try {
    if (on) localStorage.setItem(key, '1');
    else localStorage.removeItem(key);
  } catch { /* storage unavailable: behave as before the flag existed */ }
}

type SyncState = { userId: string | null; json: string | null };

/** Upload the latest list if the database does not have it yet. Serialised per user. */
function pushCategories(uid: string, sync: MutableRefObject<SyncState>, listRef: MutableRefObject<NoteCategory[]>): Promise<void> {
  return withExclusiveWrite(`note_categories:${uid}`, async () => {
    if (sync.current.userId !== uid) return; // first sync not done, or the account changed
    const rows = toRemoteCategories(listRef.current);
    const json = JSON.stringify(rows);
    const clearDirtyIfCurrent = () => {
      if (JSON.stringify(toRemoteCategories(listRef.current)) === json) writeFlag(categoriesDirtyKey(uid), false);
    };
    if (json === sync.current.json) { clearDirtyIfCurrent(); return; }
    try {
      const { error } = await supabase
        .from('note_categories')
        .upsert({ user_id: uid, categories: rows as unknown as Json }, { onConflict: 'user_id' });
      if (!error) {
        sync.current = { userId: uid, json };
        clearDirtyIfCurrent();
      } else if (isMissingTableError(error)) {
        sync.current = { userId: null, json: null }; // migration not applied yet: local only, silently
      } else {
        console.warn('note_categories write failed; kept locally and will retry', error.code ?? error.message);
      }
    } catch {
      /* offline: the dirty flag keeps local authoritative until a write lands */
    }
  });
}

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
  const sync = useRef<SyncState>({ userId: null, json: null });
  const listRef = useRef(state.list);
  listRef.current = state.list;
  const syncEnabled = authReady && !!userId && !isDemo;
  const dirtyUid = useRef<string | null>(null);
  dirtyUid.current = syncEnabled ? userId : null;

  // The account changed (sign-in finishing, demo entered): load that user's list.
  // State carries its own key so a stale list is never written under the new one.
  if (state.key !== key) setState({ key, list: loadCategories(userId) });

  useEffect(() => {
    saveCategories(state.key, state.list);
  }, [state]);

  // First sync after sign-in. Local wins if it has unsynced changes (or the row is
  // missing); otherwise the database wins, and only a device's very first sync
  // keeps local-only ids (union), so deletions on another device stay deleted.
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
        const local = listRef.current;
        const dirty = readFlag(categoriesDirtyKey(userId));
        const synced = readFlag(categoriesSyncedKey(userId));
        const target = !remote || dirty ? local : synced ? remote : mergeCategories(remote, local);
        if (JSON.stringify(target) !== JSON.stringify(local)) {
          listRef.current = target;
          setState(prev => ({ ...prev, list: target }));
        }
        sync.current = { userId, json: remote ? JSON.stringify(toRemoteCategories(remote)) : null };
        await pushCategories(userId, sync, listRef);
        if (!cancelled && sync.current.userId === userId) writeFlag(categoriesSyncedKey(userId), true);
      } catch {
        /* offline or unavailable: local only */
      }
    })();
    return () => { cancelled = true; };
  }, [syncEnabled, userId]);

  // Debounced write-through on every change (create, rename, recolour, reorder, delete).
  useEffect(() => {
    if (!syncEnabled || !userId || state.key !== key) return;
    const timer = setTimeout(() => { void pushCategories(userId, sync, listRef); }, CATEGORY_SYNC_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [state, syncEnabled, userId, key]);

  // Do not lose a pending write when the view unmounts or the page is closed.
  useEffect(() => {
    if (!syncEnabled || !userId) return;
    const flush = () => { void pushCategories(userId, sync, listRef); };
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [syncEnabled, userId]);

  const update = useCallback((fn: (list: NoteCategory[]) => NoteCategory[]) => {
    if (dirtyUid.current) writeFlag(categoriesDirtyKey(dirtyUid.current), true);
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
