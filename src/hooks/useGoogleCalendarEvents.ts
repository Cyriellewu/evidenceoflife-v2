import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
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

export interface GoogleEventPatch {
  title?: string;
  /** ISO instants; send both together when moving or resizing. */
  start?: string;
  end?: string;
}

export interface GoogleCalendarEventsApi {
  events: ImportedEvent[];
  /** PATCH an editable Google event (etag-guarded), then refetch the day. */
  updateEvent: (eventId: string, patch: GoogleEventPatch) => Promise<boolean>;
  /** DELETE a Google event, then refetch the day. */
  deleteEvent: (eventId: string) => Promise<boolean>;
}

function localTimeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}

/** The edge function answers a typed `reconnect` with HTTP 401; read it safely. */
async function isReconnectError(error: unknown): Promise<boolean> {
  try {
    const ctx = (error as { context?: Response } | null)?.context;
    if (ctx && typeof ctx.json === 'function') {
      const body = await ctx.json();
      return body?.error === 'reconnect';
    }
  } catch { /* not a JSON error body */ }
  return false;
}

function readSelectedCalendarId(): string {
  try {
    return window.localStorage.getItem('gcal.selectedCalendarId') || 'primary';
  } catch {
    return 'primary';
  }
}

/**
 * Google Calendar events for one viewed day, shaped like imported events so
 * the Plan timeline renders them with its existing block style. Editable ones
 * (see isGoogleEventEditable) can be moved/renamed/deleted via updateEvent /
 * deleteEvent, which write straight to Google and then refetch the day.
 * One fetch per (date, calendar); refetch on window focus at most every 5 min.
 * Skipped in demo mode, when signed out, when not connected, or when showInApp
 * is off. Failures (e.g. an expired token) are console.warn only.
 */
export function useGoogleCalendarEvents(dateStr: string): GoogleCalendarEventsApi {
  const { user, session, isDemo } = useAuth();
  const accessToken = session?.access_token;
  const [connected, setConnected] = useState(false);
  const [showInApp, setShowInApp] = useState<boolean>(() => readShowInApp());
  const [raw, setRaw] = useState<GoogleCalendarEventLike[]>([]);
  const [rawDay, setRawDay] = useState(dateStr);
  const events = useMemo(() => mapGoogleEventsToImported(raw, rawDay), [raw, rawDay]);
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
      setRawDay(day);
      setRaw((data?.events || []) as GoogleCalendarEventLike[]);
    } catch (err) {
      console.warn('Google Calendar events unavailable:', err);
      if (!isCancelled()) setRaw([]);
    }
  }, [accessToken]);

  // One fetch per viewed date / calendar connection.
  useEffect(() => {
    if (!enabled) { setRaw([]); return; }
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

  const invokeWrite = useCallback(async (body: Record<string, unknown>) => {
    if (!enabled || !accessToken) return null;
    const { data, error } = await supabase.functions.invoke('google-calendar-sync', {
      headers: { Authorization: `Bearer ${accessToken}` },
      body: { ...body, calendarId: readSelectedCalendarId() },
    });
    if (error) {
      if (await isReconnectError(error)) {
        toast.error('Google Calendar needs to be reconnected');
      } else {
        toast.error('Could not update Google Calendar');
      }
      return null;
    }
    return (data ?? {}) as { conflict?: boolean; gone?: boolean; success?: boolean };
  }, [enabled, accessToken]);

  // Writes bypass the 5-minute focus throttle: refetch the viewed day now.
  const refetchNow = useCallback(() => load(dateRef.current, () => false), [load]);

  const updateEvent = useCallback(async (eventId: string, patch: GoogleEventPatch) => {
    const target = raw.find(e => e.id === eventId);
    if (!enabled || !target?.etag) return false;
    const payload: Record<string, unknown> = {};
    if (patch.title !== undefined) payload.summary = patch.title;
    if (patch.start !== undefined) payload.start = { dateTime: patch.start };
    if (patch.end !== undefined) payload.end = { dateTime: patch.end };
    if (patch.start !== undefined || patch.end !== undefined) {
      const tz = localTimeZone();
      if (tz) payload.timeZone = tz;
    }
    // Show the change right away; the refetch below replaces it with Google's copy.
    setRaw(prev => prev.map(e => e.id !== eventId ? e : {
      ...e,
      title: patch.title ?? e.title,
      start: patch.start ?? e.start,
      end: patch.end ?? e.end,
    }));
    let ok = false;
    try {
      const res = await invokeWrite({ action: 'update', eventId, etag: target.etag, patch: payload });
      if (res?.conflict) toast.error('That event changed in Google Calendar. Reloaded the latest version.');
      else if (res?.gone) toast.error('That event no longer exists in Google Calendar.');
      else ok = !!res;
    } catch (err) {
      console.warn('Google Calendar update failed:', err);
      toast.error('Could not update Google Calendar');
    }
    await refetchNow();
    return ok;
  }, [enabled, raw, invokeWrite, refetchNow]);

  const deleteEvent = useCallback(async (eventId: string) => {
    if (!enabled) return false;
    let ok = false;
    try {
      const res = await invokeWrite({ action: 'delete', eventId });
      ok = !!res?.success;
    } catch (err) {
      console.warn('Google Calendar delete failed:', err);
      toast.error('Could not update Google Calendar');
    }
    await refetchNow();
    return ok;
  }, [enabled, invokeWrite, refetchNow]);

  return { events, updateEvent, deleteEvent };
}
