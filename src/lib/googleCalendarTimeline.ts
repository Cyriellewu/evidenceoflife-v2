import { format } from 'date-fns';
import type { ImportedEvent } from '@/hooks/useImportedEvents';

/** Minimal shape returned by the google-calendar-sync `list` action. */
export interface GoogleCalendarEventLike {
  id: string;
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  description?: string;
  location?: string;
  etag?: string;
  updated?: string;
  recurringEventId?: string;
  hasAttendees?: boolean;
  organizerSelf?: boolean;
}

/**
 * Safe to PATCH straight to Google: timed, not part of a recurring series, and
 * either has no guests or is organised by the user. Needs an etag for If-Match.
 */
export function isGoogleEventEditable(ev: GoogleCalendarEventLike): boolean {
  if (ev.allDay || !ev.etag) return false;
  if (ev.recurringEventId) return false;
  if (ev.hasAttendees && !ev.organizerSelf) return false;
  return true;
}

export const GOOGLE_IMPORT_BATCH_ID = 'google-calendar';
export const GOOGLE_SOURCE_FILE = 'Google Calendar';
export const GCAL_SHOW_IN_APP_KEY = 'gcal.showInApp';
export const GCAL_SHOW_IN_APP_EVENT = 'eol-gcal-show-in-app-changed';

/** Local-timezone start/end of a yyyy-MM-dd day as ISO strings (end is the last ms of the day). */
export function localDayBounds(dateStr: string): { timeMin: string; timeMax: string } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  const start = new Date(y, mo, d, 0, 0, 0, 0);
  const end = new Date(y, mo, d, 23, 59, 59, 999);
  if (Number.isNaN(start.getTime()) || start.getMonth() !== mo) return null;
  return { timeMin: start.toISOString(), timeMax: end.toISOString() };
}

/** showInApp defaults to on; only the literal string 'false' turns it off. */
export function readShowInApp(): boolean {
  try {
    if (typeof window === 'undefined') return true;
    return window.localStorage.getItem(GCAL_SHOW_IN_APP_KEY) !== 'false';
  } catch {
    return true;
  }
}

export function isGoogleImportedEvent(ev: Pick<ImportedEvent, 'import_batch_id'>): boolean {
  return ev.import_batch_id === GOOGLE_IMPORT_BATCH_ID;
}

/**
 * Map Google events into the ImportedEvent shape the Plan timeline already
 * renders. All-day events are dropped (the timeline has no untimed area), as
 * are events whose local start day is not `dayKey`.
 */
export function mapGoogleEventsToImported(
  events: GoogleCalendarEventLike[],
  dayKey: string,
): ImportedEvent[] {
  const out: ImportedEvent[] = [];
  for (const ev of events) {
    if (!ev || ev.allDay || !ev.start || !ev.id) continue;
    const start = new Date(ev.start);
    if (Number.isNaN(start.getTime())) continue;
    if (format(start, 'yyyy-MM-dd') !== dayKey) continue;
    const end = ev.end ? new Date(ev.end) : null;
    out.push({
      id: `gcal-${ev.id}`,
      title: ev.title || '(No title)',
      description: ev.description ?? null,
      start_time: ev.start,
      end_time: end && !Number.isNaN(end.getTime()) ? ev.end : null,
      timer_started_at: null,
      timer_ended_at: null,
      timer_seconds: null,
      location: ev.location ?? null,
      source_file: GOOGLE_SOURCE_FILE,
      import_batch_id: GOOGLE_IMPORT_BATCH_ID,
      is_completed: false,
      created_at: ev.start,
      gcal: { eventId: ev.id, etag: ev.etag ?? null, editable: isGoogleEventEditable(ev) },
    });
  }
  return out;
}

function dedupeKey(title: string, startIso: string): string | null {
  const t = new Date(startIso).getTime();
  if (Number.isNaN(t)) return null;
  return `${title.trim().toLowerCase()}|${t}`;
}

/** Drop Google events that match an already-imported event by title + start instant. */
export function mergeGoogleWithImported(
  imported: ImportedEvent[],
  google: ImportedEvent[],
): ImportedEvent[] {
  if (google.length === 0) return imported;
  const seen = new Set<string>();
  for (const ev of imported) {
    const k = dedupeKey(ev.title, ev.start_time);
    if (k) seen.add(k);
  }
  const extra = google.filter(g => {
    const k = dedupeKey(g.title, g.start_time);
    return !k || !seen.has(k);
  });
  return extra.length ? [...imported, ...extra] : imported;
}
