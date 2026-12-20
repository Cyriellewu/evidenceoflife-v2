import { format, parseISO } from 'date-fns';
import type { Moment } from '@/types';
import { buildTimerSpanISO, parseSubtitleDetail } from './todayHelpers';
import type { EntryEditorValues } from './EntryEditor';

/** What the shared editor opens with for a moment. */
export function momentEditValues(moment: Moment): EntryEditorValues {
  const { subtitle, detail } = parseSubtitleDetail(moment.text);
  return {
    title: subtitle,
    note: detail ?? '',
    location: moment.location ? { ...moment.location, category: moment.location.category || 'other' } : null,
    photos: moment.photos || [],
    tags: moment.tags || [],
    start: moment.timer_started_at ? format(parseISO(moment.timer_started_at), 'HH:mm') : null,
    end: moment.timer_ended_at ? format(parseISO(moment.timer_ended_at), 'HH:mm') : '',
  };
}

/** The timer fields to write for a moment's edited start/end, or {} when the
 *  time did not change. A moment that had no time can get one (from a photo's
 *  EXIF, or the Plan timeline). */
export function momentTimeUpdate(original: Moment, start: string | null, end: string): Partial<Moment> {
  if (!start) return {};
  const fallbackDateStr = format(parseISO(original.date || original.createdAt), 'yyyy-MM-dd');
  if (original.timer_started_at) {
    const origStart = format(parseISO(original.timer_started_at), 'HH:mm');
    const origEnd = original.timer_ended_at ? format(parseISO(original.timer_ended_at), 'HH:mm') : '';
    if (start === origStart && end === origEnd) return {};
  }
  const span = buildTimerSpanISO(start, end || start, {
    anchorISO: original.timer_started_at,
    fallbackDateStr,
  });
  if (!span) return {};
  return end
    ? { timer_started_at: span.startISO, timer_ended_at: span.endISO, timer_seconds: span.seconds }
    : { timer_started_at: span.startISO };
}
