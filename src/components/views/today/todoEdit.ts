import { format, parseISO } from 'date-fns';
import type { Todo } from '@/hooks/useTodos';
import { buildTimerSpanISO } from './todayHelpers';

/** The time a task shows in the Recap editor, as `HH:mm` clock strings.
 *  `start: null` hides the time chips (a timer still running is stopped from
 *  the timer, not by typing an end time here). */
export interface TodoEditSpan {
  start: string | null;
  end: string;
}

const hhmm = (iso: string) => format(parseISO(iso), 'HH:mm');

/** Which time fields the editor reads and writes for a task. A task that was
 *  timed or ticked off is edited by its actual (timer) span; a task that is
 *  only planned is edited by its plan span. */
export function todoEditTarget(todo: Todo): 'timer' | 'plan' {
  if (todo.timer_started_at || todo.is_completed || !todo.plan_started_at) return 'timer';
  return 'plan';
}

export function todoEditSpan(todo: Todo, shownAt: Date, shownEnd?: Date | null): TodoEditSpan {
  if (todo.timer_started_at) {
    if (!todo.timer_ended_at && !todo.is_completed) return { start: null, end: '' };
    const start = hhmm(todo.timer_started_at);
    if (todo.timer_ended_at) return { start, end: hhmm(todo.timer_ended_at) };
    if (todo.timer_seconds > 0) {
      const end = new Date(parseISO(todo.timer_started_at).getTime() + todo.timer_seconds * 1000);
      return { start, end: format(end, 'HH:mm') };
    }
    return { start, end: '' };
  }
  if (todo.plan_started_at) {
    return { start: hhmm(todo.plan_started_at), end: todo.plan_ended_at ? hhmm(todo.plan_ended_at) : '' };
  }
  return { start: format(shownAt, 'HH:mm'), end: shownEnd ? format(shownEnd, 'HH:mm') : '' };
}

export interface TodoEditValues {
  title: string;
  note: string;
  tags: string[];
  start: string | null;
  end: string;
}

/** The task patch for what changed in the Recap editor, or null when nothing
 *  did. Only changed fields are sent, so an untouched time never rewrites a
 *  multi-session timer total. */
export function buildTodoEditPatch(todo: Todo, values: TodoEditValues, original: TodoEditSpan): Partial<Todo> | null {
  const patch: Partial<Todo> = {};
  const title = values.title.trim();
  if (title && title !== todo.title) patch.title = title;
  const note = values.note.trim();
  if (note !== (todo.note ?? '').trim()) patch.note = note || null;
  const tags = values.tags;
  const prevTags = todo.tags || [];
  if (tags.length !== prevTags.length || tags.some((tag, i) => tag !== prevTags[i])) patch.tags = tags;

  if (values.start && original.start !== null && (values.start !== original.start || values.end !== original.end)) {
    const span = buildTimerSpanISO(values.start, values.end || values.start, {
      anchorISO: todo.timer_started_at ?? todo.plan_started_at,
      fallbackDateStr: todo.date,
    });
    if (span) {
      if (todoEditTarget(todo) === 'plan') {
        patch.plan_started_at = span.startISO;
        if (values.end) patch.plan_ended_at = span.endISO;
      } else if (values.end) {
        patch.timer_started_at = span.startISO;
        patch.timer_ended_at = span.endISO;
        patch.timer_seconds = span.seconds;
      } else {
        // No end: move the start and keep the length, so the row never reads as
        // a timer still running (timer_started_at without timer_ended_at).
        const seconds = Math.max(0, todo.timer_seconds || 0);
        patch.timer_started_at = span.startISO;
        patch.timer_ended_at = new Date(new Date(span.startISO).getTime() + seconds * 1000).toISOString();
        patch.timer_seconds = seconds;
      }
    }
  }
  return Object.keys(patch).length > 0 ? patch : null;
}
