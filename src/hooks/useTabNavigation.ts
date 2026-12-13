import { useEffect, useRef, type RefObject } from 'react';
import type { TabType } from '@/types';

const STATE_KEY = 'eolTab';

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
}: {
  activeTab: TabType;
  activeSheet?: string | null;
  setActiveTab: (tab: TabType) => void;
  scrollRef: RefObject<HTMLElement>;
  enabled?: boolean;
}) {
  const lastTab = useRef<TabType>(activeTab);
  const fromPop = useRef(false);

  useEffect(() => {
    if (!enabled) return;
    try {
      window.history.replaceState({ ...(window.history.state ?? {}), [STATE_KEY]: lastTab.current }, '');
    } catch { /* sandboxed frames */ }
    const onPop = (e: PopStateEvent) => {
      const tab = tabFromHistoryState(e.state);
      if (!tab || tab === lastTab.current) return;
      fromPop.current = true;
      setActiveTab(tab);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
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
      const idx = typeof prev.idx === 'number' ? prev.idx + 1 : undefined;
      window.history.pushState({ ...prev, ...(idx !== undefined ? { idx } : {}), [STATE_KEY]: activeTab }, '');
    } catch { /* sandboxed frames */ }
  }, [activeTab, enabled]);

  useEffect(() => {
    scrollRef.current?.scrollTo?.({ top: 0 });
  }, [activeTab, activeSheet, scrollRef]);
}
