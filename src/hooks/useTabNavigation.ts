import { useEffect, useRef, type RefObject } from 'react';
import type { TabType } from '@/types';
import { isOwnPopstate, pushHistoryEntry } from '@/hooks/useBackToClose';

const STATE_KEY = 'eolTab';
/** A touch starting this close to the left edge is the phone's back gesture too. */
const EDGE_TOUCH_PX = 24;
/** How long after such a touch a popstate still counts as that gesture. */
const EDGE_BACK_WINDOW_MS = 1500;

/**
 * Touch phones keep ONE history entry for the app's tabs. Their edge swipe opens
 * the nav drawer but is also the browser's Back gesture, and Safari previews the
 * previous entry while swiping: with one entry per tab that preview flashed the
 * home page even when the tab itself was then kept. Desktop keeps per-tab Back.
 */
export function isTouchPhone(): boolean {
  try {
    return window.matchMedia('(pointer: coarse) and (hover: none)').matches;
  } catch {
    return false;
  }
}

/** The tab a history entry was pushed for, if it was one of ours. */
export function tabFromHistoryState(state: unknown): TabType | null {
  if (state && typeof state === 'object' && STATE_KEY in state) {
    const tab = (state as Record<string, unknown>)[STATE_KEY];
    if (typeof tab === 'string') return tab as TabType;
  }
  return null;
}

/**
 * Tab changes in Index are plain React state, so without this the browser (or
 * a phone's back gesture) had no previous page to return to: back from
 * Calendar left the app. Each tab change pushes one history entry and Back
 * restores the tab; the page also starts at the top, instead of inheriting the
 * previous tab's scroll offset (which dropped Day onto a half-scrolled page).
 */
export function useTabNavigation({
  activeTab,
  activeSheet,
  setActiveTab,
  scrollRef,
  enabled = true,
  onEdgeBack,
}: {
  activeTab: TabType;
  activeSheet?: string | null;
  setActiveTab: (tab: TabType) => void;
  scrollRef: RefObject<HTMLElement>;
  enabled?: boolean;
  /** The phone's edge-swipe back gesture was swallowed; Index opens the drawer instead. */
  onEdgeBack?: () => void;
}) {
  const onEdgeBackRef = useRef(onEdgeBack);
  onEdgeBackRef.current = onEdgeBack;
  const lastTab = useRef<TabType>(activeTab);
  const fromPop = useRef(false);
  const edgeTouchAt = useRef(-Infinity);
  const undoing = useRef(false);

  useEffect(() => {
    if (!enabled) return;
    try {
      window.history.replaceState({ ...(window.history.state ?? {}), [STATE_KEY]: lastTab.current }, '');
    } catch { /* sandboxed frames */ }
    // Swiping in from the left edge opens the nav drawer, but phone browsers
    // read the same swipe as Back and pop the tab entry (Calendar -> Today).
    const onTouch = (e: TouchEvent) => {
      const t = e.touches[0];
      if (t && t.clientX <= EDGE_TOUCH_PX) edgeTouchAt.current = performance.now();
    };
    const onPop = (e: PopStateEvent) => {
      // A closed layer dropping its own entry: the tab did not change.
      if (isOwnPopstate(e)) return;
      if (undoing.current) { undoing.current = false; return; }
      const tab = tabFromHistoryState(e.state);
      if (tab && tab !== lastTab.current && performance.now() - edgeTouchAt.current < EDGE_BACK_WINDOW_MS) {
        edgeTouchAt.current = -Infinity;
        undoing.current = true;
        try { window.history.forward(); } catch { undoing.current = false; }
        onEdgeBackRef.current?.();
        return;
      }
      if (!tab || tab === lastTab.current) return;
      fromPop.current = true;
      setActiveTab(tab);
    };
    window.addEventListener('popstate', onPop);
    document.addEventListener('touchstart', onTouch, { passive: true, capture: true });
    return () => {
      window.removeEventListener('popstate', onPop);
      document.removeEventListener('touchstart', onTouch, { capture: true });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- registered once; lastTab is a ref
  }, [enabled]);

  useEffect(() => {
    if (lastTab.current === activeTab) return;
    lastTab.current = activeTab;
    if (!enabled) return;
    if (fromPop.current) {
      fromPop.current = false;
      return;
    }
    try {
      const prev = window.history.state ?? {};
      if (isTouchPhone()) {
        window.history.replaceState({ ...prev, [STATE_KEY]: activeTab }, '');
        return;
      }
      pushHistoryEntry({ [STATE_KEY]: activeTab });
    } catch { /* sandboxed frames */ }
  }, [activeTab, enabled]);

  useEffect(() => {
    scrollRef.current?.scrollTo?.({ top: 0 });
  }, [activeTab, activeSheet, scrollRef]);
}
