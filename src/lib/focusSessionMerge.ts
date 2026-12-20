// One task, one entry.
//
// Stopping a timer without "Task is done" leaves the task open and logs the
// session as a `focus-session` moment (see `planStop`). Every list that shows a
// day's tasks AND its moments would otherwise show that work twice: the task
// row and a "<task title> 1h 30m" moment row next to it. These helpers find the
// task a session belongs to so lists can fold the session into the task row.

import { parseISO } from 'date-fns';

export interface FocusSessionLike {
  id: string;
  tags?: string[] | null;
  text?: string | null;
  timer_started_at?: string | null;
  timer_ended_at?: string | null;
  timer_seconds?: number | null;
}

export interface TaskLike {
  id: string;
  title: string;
}

/**
 * The id of the task in `todos` this focus-session moment was timed for, or
 * null. Found by the `todo-session:<id>` tag; older moments without the tag are
 * titled `<task title>` or `<task title> · <note>` and match one task uniquely.
 */
export function focusSessionParentId(m: FocusSessionLike, todos: readonly TaskLike[]): string | null {
  const tags = m.tags || [];
  if (!tags.includes('focus-session')) return null;
  const sessionTag = tags.find(t => t.startsWith('todo-session:'));
  if (sessionTag) {
    const id = sessionTag.slice('todo-session:'.length);
    return todos.some(t => t.id === id) ? id : null;
  }
  const head = (m.text || '').split(' · ')[0].trim();
  if (!head) return null;
  const hits = todos.filter(t => t.title.trim() === head);
  return hits.length === 1 ? hits[0].id : null;
}

export interface MergedSessions {
  /** earliest session start (epoch ms), null when no session had a usable start */
  startMs: number | null;
  /** latest session end (epoch ms) */
  endMs: number | null;
  /** logged seconds across the task's sessions */
  seconds: number;
}

export interface TaskSessionMerge {
  /** moments folded into a task row — lists skip these */
  hiddenMomentIds: Set<string>;
  /** per task id: the span and logged time of its folded sessions */
  byTodo: Map<string, MergedSessions>;
}

function sessionSpan(m: FocusSessionLike): { startMs: number; endMs: number; seconds: number } | null {
  if (!m.timer_started_at) return null;
  const startMs = parseISO(m.timer_started_at).getTime();
  if (!Number.isFinite(startMs)) return null;
  const endParsed = m.timer_ended_at ? parseISO(m.timer_ended_at).getTime() : NaN;
  const seconds = (m.timer_seconds ?? 0) > 0
    ? (m.timer_seconds as number)
    : Number.isFinite(endParsed) && endParsed > startMs ? (endParsed - startMs) / 1000 : 0;
  const endMs = Number.isFinite(endParsed) && endParsed > startMs ? endParsed : startMs + seconds * 1000;
  return { startMs, endMs, seconds };
}

/**
 * Fold one day's focus-session moments into the tasks shown that day. A moment
 * whose task is in `shownTodos` is hidden and its span/seconds credited to the
 * task; standalone sessions (no task, or the task isn't shown) stay as they are.
 */
export function mergeFocusSessionsIntoTasks(
  shownTodos: readonly TaskLike[],
  moments: readonly FocusSessionLike[],
): TaskSessionMerge {
  const hiddenMomentIds = new Set<string>();
  const byTodo = new Map<string, MergedSessions>();
  if (shownTodos.length === 0) return { hiddenMomentIds, byTodo };
  for (const m of moments) {
    const parentId = focusSessionParentId(m, shownTodos);
    if (!parentId) continue;
    hiddenMomentIds.add(m.id);
    const span = sessionSpan(m);
    const cur = byTodo.get(parentId) ?? { startMs: null, endMs: null, seconds: 0 };
    if (span) {
      cur.startMs = cur.startMs == null ? span.startMs : Math.min(cur.startMs, span.startMs);
      cur.endMs = cur.endMs == null ? span.endMs : Math.max(cur.endMs, span.endMs);
      cur.seconds += span.seconds;
    }
    byTodo.set(parentId, cur);
  }
  return { hiddenMomentIds, byTodo };
}

/**
 * Widen a task's grid slot (start + duration, local wall clock) so it also covers
 * its folded sessions: a session that ran past the plan isn't cut off.
 */
export function widenSlotToSessions(
  slot: { hour: number; minute: number; durationMinutes: number },
  logged: MergedSessions | undefined,
): { hour: number; minute: number; durationMinutes: number } {
  if (!logged || logged.startMs == null || logged.endMs == null) return slot;
  const s = new Date(logged.startMs);
  const e = new Date(logged.endMs);
  const sMin = s.getHours() * 60 + s.getMinutes();
  // a session crossing midnight runs to the end of this day's grid
  const eMin = e.toDateString() === s.toDateString() ? e.getHours() * 60 + e.getMinutes() : 24 * 60;
  const slotStart = slot.hour * 60 + slot.minute;
  const start = Math.min(slotStart, sMin);
  const end = Math.max(slotStart + slot.durationMinutes, eMin);
  return { hour: Math.floor(start / 60), minute: start % 60, durationMinutes: Math.max(15, end - start) };
}
