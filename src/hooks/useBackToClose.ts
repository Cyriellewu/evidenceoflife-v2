import { useEffect, useRef } from 'react';

/**
 * Sub-pages and cards (Upcoming, Travel stamps, Notes, What to eat, a Map
 * city) are React state, not routes, so the phone's Back gesture used to skip
 * them and leave the app. While `openKey` is set this keeps one history entry
 * for it: Back pops that entry and calls `close`, so you land on the parent
 * page. Closing from the UI drops the entry again, so Back never "reopens"
 * nothing or needs pressing twice.
 *
 * `field` names this layer in history.state; nested layers (a card opened on
 * a sub-page) each use their own field. `holdKey` is what else changes the
 * page (Index passes the active tab): if it changes in the same commit that
 * closes the layer, the entry is kept as that tab's history instead of being
 * popped, so the tab history in useTabNavigation stays intact.
 */
export function useBackToClose({
  field,
  openKey,
  close,
  enabled = true,
  holdKey,
}: {
  field: string;
  openKey: string | null;
  close: () => void;
  enabled?: boolean;
  holdKey?: string;
}) {
  const closeRef = useRef(close);
  closeRef.current = close;
  const openRef = useRef<string | null>(openKey);
  const lastKey = useRef<string | null>(null);
  const lastHold = useRef(holdKey);
  const fromPop = useRef(false);
  const ignorePop = useRef(false);

  useEffect(() => {
    if (!enabled) return;
    const onPop = (e: PopStateEvent) => {
      if (ignorePop.current) { ignorePop.current = false; return; }
      const open = openRef.current;
      if (!open) return;
      const state = e.state as Record<string, unknown> | null;
      if (state?.[field] === open) return;
      fromPop.current = true;
      closeRef.current();
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [enabled, field]);

  useEffect(() => {
    openRef.current = openKey;
    const prev = lastKey.current;
    const holdChanged = lastHold.current !== holdKey;
    lastKey.current = openKey;
    lastHold.current = holdKey;
    if (!enabled || prev === openKey) return;
    if (fromPop.current) {
      fromPop.current = false;
      return;
    }
    try {
      const state = (window.history.state ?? {}) as Record<string, unknown>;
      if (openKey && !prev) {
        const idx = typeof state.idx === 'number' ? state.idx + 1 : undefined;
        window.history.pushState({ ...state, ...(idx !== undefined ? { idx } : {}), [field]: openKey }, '');
      } else if (openKey && prev) {
        // Switched within the layer (Deadlines → Habits): same entry.
        window.history.replaceState({ ...state, [field]: openKey }, '');
      } else if (state[field] === prev) {
        // Closed from the UI while our entry is on top.
        if (holdChanged) {
          const rest = { ...state };
          delete rest[field];
          window.history.replaceState(rest, '');
        } else {
          ignorePop.current = true;
          window.history.back();
        }
      }
    } catch {
      /* sandboxed frames */
    }
  }, [openKey, holdKey, enabled, field]);
}
