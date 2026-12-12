import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import type { ImportedEvent } from '@/hooks/useImportedEvents';
import {
  GCAL_SHOW_IN_APP_EVENT,
  localDayBounds,
  mapGoogleEventsToImported,
  readShowInApp,
  type GoogleCalendarEventLike,
} from '@/lib/googleCalendarTimeline';

export const GCAL_FOCUS_REFETCH_MS = 5 * 60 * 1000;

function readSelectedCalendarId(): string {
  try {
    return window.localStorage.getItem('gcal.selectedCalendarId') || 'primary';
  } catch {
    return 'primary';
  }
}

/**
 * Read-only Google Calendar events for one viewed day, shaped like imported
 * events so the Plan timeline renders them with its existing block style.
 * One fetch per (date, calendar); refetch on window focus at most every 5 min.
 * Skipped in demo mode, when signed out, when not connected, or when showInApp
 * is off. Failures (e.g. an expired token) are console.warn only.
 */
export function useGoogleCalendarEvents(dateStr: string): ImportedEvent[] {
  const { user, session, isDemo } = useAuth();
  const accessToken = session?.access_token;
  const [connected, setConnected] = useState(false);
  const [showInApp, setShowInApp] = useState<boolean>(() => readShowInApp());
  const [events, setEvents] = useState<ImportedEvent[]>([]);
  const lastFetchRef = useRef(0);
  const dateRef = useRef(dateStr);
  dateRef.current = dateStr;

  const enabled = !!user && !isDemo && !!accessToken && connected && showInApp;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sync = () => setShowInApp(readShowInApp());
    window.addEventListener(GCAL_SHOW_IN_APP_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(GCAL_SHOW_IN_APP_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  useEffect(() => {
    if (!user || isDemo) { setConnected(false); return; }
    let cancelled = false;
    Promise.resolve(supabase.rpc('is_google_calendar_connected'))
      .then(({ data, error }) => { if (!cancelled) setConnected(!!data && !error); })
      .catch(err => { console.warn('Google Calendar connection check failed:', err); });
    return () => { cancelled = true; };
  }, [user, isDemo]);

  const load = useCallback(async (day: string, isCancelled: () => boolean) => {
    const bounds = localDayBounds(day);
    if (!bounds || !accessToken) return;
    lastFetchRef.current = Date.now();
    try {
      const { data, error } = await supabase.functions.invoke('google-calendar-sync', {
        headers: { Authorization: `Bearer ${accessToken}` },
        body: { action: 'list', date: day, ...bounds, calendarId: readSelectedCalendarId() },
      });
      if (error) throw error;
      if (isCancelled()) return;
      setEvents(mapGoogleEventsToImported((data?.events || []) as GoogleCalendarEventLike[], day));
    } catch (err) {
      console.warn('Google Calendar events unavailable:', err);
      if (!isCancelled()) setEvents([]);
    }
  }, [accessToken]);

  // One fetch per viewed date / calendar connection.
  useEffect(() => {
    if (!enabled) { setEvents([]); return; }
    let cancelled = false;
    void load(dateStr, () => cancelled);
    return () => { cancelled = true; };
  }, [enabled, dateStr, load]);

  // Refetch on focus, throttled to once per 5 minutes.
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;
    const onFocus = () => {
      if (document.visibilityState === 'hidden') return;
      if (Date.now() - lastFetchRef.current < GCAL_FOCUS_REFETCH_MS) return;
      void load(dateRef.current, () => false);
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [enabled, load]);

  return events;
}
