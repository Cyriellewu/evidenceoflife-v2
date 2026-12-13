import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import {
  addCategory,
  categoriesKey,
  cycleCategoryColor,
  loadCategories,
  removeCategory,
  renameCategory,
  saveCategories,
  type NoteCategory,
} from '@/lib/noteCategories';
import { moveItem } from '@/lib/reorder';

/** The user's note categories, persisted per user in localStorage (no schema change). */
export function useNoteCategories() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const key = categoriesKey(userId);
  const [state, setState] = useState(() => ({ key, list: loadCategories(userId) }));

  // The account changed (sign-in finishing, demo entered): load that user's list.
  // State carries its own key so a stale list is never written under the new one.
  if (state.key !== key) setState({ key, list: loadCategories(userId) });

  useEffect(() => {
    saveCategories(state.key, state.list);
  }, [state]);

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
