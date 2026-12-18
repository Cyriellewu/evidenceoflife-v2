import { useEffect, useRef } from 'react';
import { RETURN_TO_TODAY_AFTER_MS } from '@/hooks/useFollowToday';

/**
 * Calls `onReturn` when the page comes back into view after a long time away.
 *
 * Reopening the app on a phone (home-screen app or a browser tab) usually
 * resumes the same page with its JS state intact, so it is not a fresh load.
 * After a long absence it should still feel like one. Short trips away (photo
 * picker, camera, a quick app switch) do not count.
 */
export function useLongAwayReturn({ enabled, onReturn, afterMs = RETURN_TO_TODAY_AFTER_MS }: { enabled: boolean; onReturn: () => void; afterMs?: number }) {
  const onReturnRef = useRef(onReturn);
  onReturnRef.current = onReturn;
  useEffect(() => {
    if (!enabled) return;
    let leftAt: number | null = null;
    const left = () => { if (leftAt == null) leftAt = Date.now(); };
    const back = () => {
      if (leftAt == null) return;
      const away = Date.now() - leftAt;
      leftAt = null;
      if (away >= afterMs) onReturnRef.current();
    };
    const onVisibility = () => { if (document.visibilityState === 'visible') back(); else left(); };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', left);
    window.addEventListener('pageshow', back);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', left);
      window.removeEventListener('pageshow', back);
    };
  }, [enabled, afterMs]);
}
