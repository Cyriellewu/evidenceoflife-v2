import { useEffect, useRef } from 'react';

/** Away longer than this (app switched, phone locked): coming back lands on today again. */
export const RETURN_TO_TODAY_AFTER_MS = 30 * 60_000;

/**
 * Keeps the home page on the real date while it is following today: a minute
 * tick, plus a check when the page comes back into view.
 *
 * A day the person picked on purpose stays put across short trips away — the
 * photo picker, the camera, a quick app switch hide the page too, and jumping
 * to another day the moment they come back loses their place. Only a long
 * absence brings the page back to today.
 */
export function useFollowToday({ enabled, following, onSync }: { enabled: boolean; following: boolean; onSync: () => void }) {
  const onSyncRef = useRef(onSync);
  onSyncRef.current = onSync;
  useEffect(() => {
    if (!enabled) return;
    let leftAt: number | null = null;
    const sync = () => onSyncRef.current();
    const back = () => {
      const away = leftAt == null ? 0 : Date.now() - leftAt;
      leftAt = null;
      if (following || away >= RETURN_TO_TODAY_AFTER_MS) sync();
    };
    const left = () => { if (leftAt == null) leftAt = Date.now(); };
    const onVisibility = () => { if (document.visibilityState === 'visible') back(); else left(); };
    if (following) sync();
    const intervalId = following ? window.setInterval(sync, 60_000) : null;
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', left);
    window.addEventListener('focus', back);
    return () => {
      if (intervalId != null) window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', left);
      window.removeEventListener('focus', back);
    };
  }, [enabled, following]);
}
