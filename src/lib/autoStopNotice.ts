/**
 * Remembers, on this device, that the forgotten-timer guard (useTimerAutoStop)
 * stopped a task's timer, so the task row can say so and show what was logged.
 *
 * Without it an auto-stopped task looks like every other open task: the live
 * timer is gone and the row shows no time, so the owner read it as the work
 * being erased (2026-12-23). The note belongs to one stop: it shows only while
 * the task's timer_ended_at is still the end the guard wrote, so resuming or
 * re-timing the task retires it. No database column; per device, like pauses.
 */

const STORAGE_KEY = 'eol-auto-stopped-timers';
const KEEP_MS = 14 * 24 * 3600 * 1000;

export interface AutoStopNotice {
  /** the timer_ended_at the guard wrote */
  endISO: string;
  /** seconds this session logged */
  sessionSec: number;
}

function load(): Record<string, AutoStopNotice> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === 'object' ? parsed as Record<string, AutoStopNotice> : {};
  } catch {
    return {};
  }
}

export function saveAutoStopNotice(todoId: string, notice: AutoStopNotice, now = Date.now()) {
  const all = load();
  // Old notes can never match again once a week or two has passed; drop them.
  for (const [id, n] of Object.entries(all)) {
    const end = new Date(n?.endISO).getTime();
    if (!Number.isFinite(end) || now - end > KEEP_MS) delete all[id];
  }
  all[todoId] = notice;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
  } catch {
    // private mode / quota: the toast still told the user
  }
}

/** The note for this task's current stop, or null when the task has moved on. */
export function getAutoStopNotice(todo: {
  id: string;
  timer_started_at: string | null;
  timer_ended_at: string | null;
  is_completed: boolean;
}): AutoStopNotice | null {
  if (todo.is_completed || todo.timer_started_at || !todo.timer_ended_at) return null;
  const n = load()[todo.id];
  if (!n || typeof n.sessionSec !== 'number' || n.sessionSec <= 0) return null;
  const a = new Date(n.endISO).getTime();
  const b = new Date(todo.timer_ended_at).getTime();
  return Number.isFinite(a) && a === b ? n : null;
}
