/**
 * Focus timer rules — the one place that decides how long a session ran and
 * how it ends. Pure functions only (no React, no Supabase) so every rule has a
 * unit test. Components call these instead of re-deriving the maths.
 *
 * Data model (unchanged, lives on the todo row):
 *   timer_started_at  start of the CURRENT session (null when not running)
 *   timer_ended_at    set when the session stopped (null while running)
 *   timer_seconds     seconds banked from earlier sessions
 * Pause state lives on the device: { pausedAt, totalPausedMs } per todo.
 *
 * Invariants:
 *   - running  ⇔ timer_started_at set and timer_ended_at null
 *   - a session's worked seconds never include paused time and never exceed
 *     the auto-stop cap
 *   - a stopped session's end is never after the last moment of real work
 *     (a timer paused overnight ends at the pause, not hours later)
 */

import { extractLeadingEmoji } from '@/lib/emoji';
import type { Todo, TodoStep } from '@/hooks/useTodos';

export interface PauseState {
  /** epoch ms when the current pause began, or null if not paused */
  pausedAt: number | null;
  /** paused time already finished, in ms */
  totalPausedMs: number;
}

export interface TimerFields {
  timer_started_at?: string | null;
  timer_ended_at?: string | null;
  timer_seconds?: number | null;
}

/** A focus timer running this long was left on by mistake. */
export const AUTO_STOP_TIMER_HOURS = 8;
/** A break this long means the session is over: it ends where the break began. */
export const LONG_BREAK_MINUTES = 30;

const toMs = (iso: string | null | undefined): number | null => {
  if (!iso) return null;
  const ms = new Date(iso).getTime();
  return Number.isFinite(ms) ? ms : null;
};

export function isTimerRunning(t: TimerFields, now = Date.now()): boolean {
  const start = toMs(t.timer_started_at);
  return start != null && !t.timer_ended_at && start <= now;
}

/**
 * Every timer the shell chip should show: this day's running todos plus any
 * from earlier days that are still going (a cross-midnight session, or a task
 * carried over from an earlier day and started today), each once. The predicate is wrapped on purpose: handing it straight to
 * `filter` feeds the array index in as `now`, and every timer then reads as
 * "starts in the future", so no chip ever showed outside the Plan view.
 */
export function collectRunningTodos<T extends { id: string; timer_started_at: string | null; timer_ended_at: string | null }>(
  todos: readonly T[],
  prevDayTodos: readonly T[] | undefined,
  now = Date.now(),
): T[] {
  const running = todos.filter(t => isTodoTimerRunning(t, now));
  const seen = new Set(todos.map(t => t.id));
  const carried = (prevDayTodos ?? []).filter(t => {
    if (seen.has(t.id) || !isTodoTimerRunning(t, now)) return false;
    seen.add(t.id);
    return true;
  });
  return [...running, ...carried];
}

export interface RunningStep {
  step: TodoStep;
  parentId: string;
  parentTitle: string;
  /** Todo-shaped view of the step so the shared FloatingTimer can render it.
   *  Its start is back-dated by the banked seconds, so the capsule reads
   *  timer_seconds + (now - timer_started_at), the step's lifetime time. */
  todo: Todo;
}

/**
 * Steps whose own timer is running, each once, skipping steps of a completed
 * parent (a forgotten step must not float forever). Step timers live only in
 * `stepsByParent`, so the todo-level scan above never sees them.
 */
export function collectRunningSteps(
  stepsByParent: Readonly<Record<string, readonly TodoStep[]>>,
  todos: readonly Todo[],
  now = Date.now(),
): RunningStep[] {
  const out: RunningStep[] = [];
  const seen = new Set<string>();
  for (const [parentId, steps] of Object.entries(stepsByParent)) {
    const parent = todos.find(t => t.id === parentId);
    if (parent?.is_completed) continue;
    for (const step of steps) {
      if (seen.has(step.id) || !isTimerRunning({ timer_started_at: step.timer_started_at ?? null, timer_ended_at: null }, now)) continue;
      seen.add(step.id);
      const banked = Math.max(0, step.timer_seconds ?? 0);
      out.push({
        step,
        parentId,
        parentTitle: parent?.title ?? '',
        todo: {
          id: step.id,
          title: step.title,
          date: parent?.date ?? '',
          time_segment: parent?.time_segment ?? 'anytime',
          progress: 0,
          is_completed: false,
          due_date: null,
          sort_order: step.sort_order,
          created_at: parent?.created_at ?? '',
          timer_started_at: new Date(new Date(step.timer_started_at as string).getTime() - banked * 1000).toISOString(),
          timer_ended_at: null,
          timer_seconds: 0,
          tags: parent?.tags ?? [],
          plan_started_at: null,
          plan_ended_at: null,
        },
      });
    }
  }
  return out;
}

/**
 * Flip a todo's pause state: pause now, or resume and bank the finished pause.
 * Same arithmetic as the overlay's Rest button and the floating pill toggle.
 */
export function togglePause(state: PauseState | undefined, now: number): PauseState {
  const current = state ?? { pausedAt: null, totalPausedMs: 0 };
  if (current.pausedAt !== null) {
    return { pausedAt: null, totalPausedMs: current.totalPausedMs + (now - current.pausedAt) };
  }
  return { ...current, pausedAt: now };
}

/**
 * Is a todo's own timer running right now? Same rule as the former
 * `isActivelyRunningTodo` copies in PlanView and Index, which are identical to
 * `isTimerRunning` (started, not ended, start not in the future).
 */
export function isTodoTimerRunning(
  todo: { timer_started_at: string | null; timer_ended_at: string | null },
  now = Date.now(),
): boolean {
  return isTimerRunning(todo, now);
}

/**
 * What a drop onto the Plan timeline writes. A past slot means "I already did
 * this" and logs actual time + done, but a task whose timer is RUNNING keeps
 * its live session: only the planned time moves.
 */
export function timelineDropPatch(o: {
  startISO: string;
  endISO: string;
  durationSec: number;
  slotHasPassed: boolean;
  timerRunning: boolean;
}) {
  if (o.slotHasPassed && !o.timerRunning) {
    return {
      timer_started_at: o.startISO,
      timer_ended_at: o.endISO,
      timer_seconds: o.durationSec,
      is_completed: true,
      progress: 100,
      plan_started_at: null,
      plan_ended_at: null,
    };
  }
  return { plan_started_at: o.startISO, plan_ended_at: o.endISO };
}

/**
 * What ticking a task done writes to its timer when nothing is running and
 * nothing was planned (PlanView's checkbox): a short default span ending now.
 * A task that already logged time keeps it: "Save and continue" and the 8h
 * auto-stop leave it open with no span, the total banked in timer_seconds and
 * the session as a focus-session moment. A made-up span ending at the tick
 * would replace that total and stretch the task's row to the tick time (an
 * 8h session ticked after midnight filled Recap to 24:00, no gap to fill in).
 */
export function autoDoneTimerPatch(t: TimerFields, durationMinutes: number, now: number): TimerFields {
  if ((t.timer_seconds ?? 0) > 0 || t.timer_ended_at) return {};
  return {
    timer_started_at: new Date(now - durationMinutes * 60_000).toISOString(),
    timer_ended_at: new Date(now).toISOString(),
    timer_seconds: durationMinutes * 60,
  };
}

/**
 * The pause that applies to the session starting at `startMs`. A pause that
 * began BEFORE the session started belongs to an earlier session (the timer was
 * stopped and restarted elsewhere, e.g. by the Claude connector, leaving this
 * device's stored pause behind), so it is ignored. A pause at exactly the start
 * still counts.
 */
export function livePausedAt(pause: PauseState | undefined, startMs: number): number | null {
  const at = pause?.pausedAt;
  return at != null && at >= startMs ? at : null;
}

/**
 * The last moment of work in the session starting at `startMs`: the moment the
 * current pause began, or `now` while running. A paused session's block stops
 * growing here, and Finish while paused ends the session here (as auto-stop does).
 */
export function workEndMs(pause: PauseState | undefined, startMs: number, now: number): number {
  const at = livePausedAt(pause, startMs);
  return at != null ? Math.min(at, now) : now;
}

/**
 * Paused time inside a session that ends at `endMs`: the finished pauses plus
 * whatever part of the current pause lies before `endMs`. Ending at the moment
 * the pause began therefore subtracts that pause zero times, not twice.
 */
export function pausedMsBefore(pause: PauseState | undefined, startMs: number, endMs: number): number {
  const at = livePausedAt(pause, startMs);
  const ongoing = at != null ? Math.max(0, endMs - at) : 0;
  return Math.max(0, pause?.totalPausedMs ?? 0) + ongoing;
}

/** Seconds of real work in the current session (pauses excluded, never negative). */
export function sessionElapsedSec(startISO: string | null | undefined, pause: PauseState | undefined, now: number): number {
  const start = toMs(startISO);
  if (start == null) return 0;
  const pausedAt = livePausedAt(pause, start);
  const ongoingPause = pausedAt != null ? Math.max(0, now - pausedAt) : 0;
  const paused = Math.max(0, pause?.totalPausedMs ?? 0) + ongoingPause;
  return Math.max(0, Math.floor((now - start - paused) / 1000));
}

/** Banked seconds + the current session. */
export function totalElapsedSec(t: TimerFields, pause: PauseState | undefined, now: number): number {
  const banked = Math.max(0, t.timer_seconds ?? 0);
  return isTimerRunning(t, now) ? banked + sessionElapsedSec(t.timer_started_at, pause, now) : banked;
}

export interface AutoStopPlan {
  /** when the session is recorded as ending (never after real work stopped) */
  endISO: string;
  /** worked seconds of this session, capped */
  sessionSec: number;
  /** value to store in timer_seconds */
  totalSec: number;
  /** why it stopped: left running, or a break that never ended */
  reason: 'forgotten' | 'long-break';
}

/**
 * Forgotten-timer rule. Returns null while the timer is legitimately running.
 * Once `capHours` of wall-clock time have passed since the session started,
 * the session is closed at the last moment of real work:
 *   - paused → at the pause
 *   - not paused → after `capHours` of work (pauses added back)
 * and its worked time is capped at `capHours`.
 * A break of `breakMinutes` or more also ends the session, at the moment the
 * break began: the record shows the work that actually happened, not a
 * session that sat paused for hours.
 */
export function planAutoStop(
  t: TimerFields,
  pause: PauseState | undefined,
  now: number,
  capHours = AUTO_STOP_TIMER_HOURS,
  breakMinutes = LONG_BREAK_MINUTES,
): AutoStopPlan | null {
  if (!isTimerRunning(t, now)) return null;
  const start = toMs(t.timer_started_at)!;
  const capMs = capHours * 3600 * 1000;
  const pausedAt = livePausedAt(pause, start);
  const longBreak = pausedAt != null && now - pausedAt >= breakMinutes * 60_000;
  if (now - start < capMs && !longBreak) return null;

  const finishedPauses = Math.max(0, pause?.totalPausedMs ?? 0);
  const lastWork = pausedAt != null ? Math.min(pausedAt, now) : now;
  const workedMs = Math.max(0, lastWork - start - finishedPauses);
  const cappedWorkMs = Math.min(workedMs, capMs);
  const endMs = Math.min(lastWork, start + finishedPauses + cappedWorkMs);
  const sessionSec = Math.floor(cappedWorkMs / 1000);
  return {
    endISO: new Date(endMs).toISOString(),
    sessionSec,
    totalSec: Math.max(0, t.timer_seconds ?? 0) + sessionSec,
    reason: longBreak ? 'long-break' : 'forgotten',
  };
}

/**
 * Auto-stop acts on a snapshot that may be stale (a sleeping tab, a second
 * device). Apply it only if the freshly read row is still the same running
 * session: same start, not ended. A missing row means the task is gone.
 */
export function shouldApplyAutoStop(
  fresh: { timer_started_at: string | null; timer_ended_at: string | null } | null | undefined,
  snapStart: string | null | undefined,
): boolean {
  if (!fresh || !snapStart) return false;
  if (fresh.timer_ended_at != null) return false;
  const a = toMs(fresh.timer_started_at);
  const b = toMs(snapStart);
  return a != null && b != null && a === b;
}

export interface SessionMomentKey {
  tags?: string[] | null;
  timer_started_at?: string | null;
}

/** The session tag (`todo-session:<todoId>`) a focus-session moment carries. */
export const sessionTagOf = (m: SessionMomentKey): string | undefined =>
  m.tags?.find(tag => tag.startsWith('todo-session:'));

/**
 * One focus session = one moment. Returns the already-saved moment for the
 * same task and the same start time, if any.
 */
export function findDuplicateSessionMoment<T extends SessionMomentKey>(existing: T[], draft: SessionMomentKey): T | undefined {
  const tag = sessionTagOf(draft);
  const start = toMs(draft.timer_started_at);
  if (!tag || start == null) return undefined;
  return existing.find(m => m.tags?.includes(tag) && toMs(m.timer_started_at) === start);
}

/**
 * Apply a write to every in-memory copy of a todo list (today, past-day open
 * tasks, yesterday's cross-midnight copy). A copy that misses a stop keeps a
 * dead timer "running".
 */
export function patchTodoList<T extends { id: string }>(list: T[], id: string, updates: Partial<T>): T[] {
  return list.some(t => t.id === id) ? list.map(t => (t.id === id ? { ...t, ...updates } : t)) : list;
}

const localDayOf = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/**
 * The moment that records one finished focus session. Filed on the day the
 * session STARTED (a session from 23:30 to 00:40 belongs to the earlier day),
 * tagged so it groups with its task and can be de-duplicated.
 */
export function buildSessionMomentDraft(
  todo: { id: string; title: string; tags?: string[] | null },
  startISO: string,
  endISO: string,
  workingSec: number,
  emoji?: string,
) {
  const startMs = toMs(startISO);
  return {
    ...(startMs != null ? { date: localDayOf(startMs) } : {}),
    text: todo.title,
    emoji,
    photos: [] as string[],
    tags: ['focus-session', `todo-session:${todo.id}`, ...(todo.tags || [])],
    timer_started_at: startISO,
    timer_ended_at: endISO,
    timer_seconds: Math.max(0, Math.floor(workingSec)),
  };
}

/**
 * Moments use timer_started_at for two things: a note pinned to a time (no
 * end, timer_seconds null) and a running moment timer. A running moment
 * timer is written with timer_seconds = 0 when it starts, which is what tells
 * them apart. Only a running one may be counted up to "now".
 */
export function isMomentTimerRunning(m: TimerFields): boolean {
  return !!m.timer_started_at && !m.timer_ended_at && m.timer_seconds === 0;
}

export interface PlanStopTodo {
  id: string;
  title: string;
  tags?: string[] | null;
  progress?: number | null;
  parent_due_id?: string | null;
  plan_started_at?: string | null;
  plan_ended_at?: string | null;
  timer_started_at: string | null;
  timer_ended_at: string | null;
  timer_seconds?: number | null;
}

/**
 * A running timer started on the same day as its plan slot has the plan
 * window as its actual span (only for a fresh first session). Pure form of
 * PlanView's getInheritedPlanActualRange.
 */
export function inheritedPlanRange(
  todo: Pick<PlanStopTodo, 'plan_started_at' | 'plan_ended_at' | 'timer_started_at' | 'timer_ended_at' | 'timer_seconds'>,
): { startISO: string; endISO: string } | null {
  if (!todo.plan_started_at || !todo.plan_ended_at) return null;
  if (!todo.timer_started_at) return null;
  if ((todo.timer_seconds || 0) > 0 || todo.timer_ended_at) return null;

  const planStartMs = new Date(todo.plan_started_at).getTime();
  const planEndMs = new Date(todo.plan_ended_at).getTime();
  if (!Number.isFinite(planStartMs) || !Number.isFinite(planEndMs) || planEndMs <= planStartMs) {
    return null;
  }

  // Only inherit when plan and timer started on the SAME day: a timer forgotten
  // overnight has its plan rolled forward to today.
  const timerStartMs = new Date(todo.timer_started_at).getTime();
  if (
    !Number.isFinite(timerStartMs) ||
    new Date(planStartMs).toDateString() !== new Date(timerStartMs).toDateString()
  ) {
    return null;
  }

  return { startISO: todo.plan_started_at, endISO: todo.plan_ended_at };
}

export type PlanStopKind = 'complete' | 'save_continue' | 'finish_at' | 'cancel';

export interface PlanStopInput {
  kind: PlanStopKind;
  /** the todo as the overlay saw it (timer_started_at already the fresh start) */
  todo: PlanStopTodo;
  workingSec: number;
  /** complete: slider value (undefined = 100); save_continue: undefined falls back to todo.progress; finish_at: progress used when not completed */
  progress?: number | null;
  /** finish_at only */
  completed?: boolean;
  endedAtISO: string;
  /** the day PlanView is showing (yyyy-MM-dd) */
  viewedDate: string;
  /**
   * The start the person set by hand ("I really began at 2"). Wins over the
   * saved start and over a same-day plan slot; the guard keeps the saved one.
   */
  startedAtISO?: string | null;
}

export interface PlanStopResult {
  todoPatch: {
    timer_started_at: string | null;
    timer_ended_at: string | null;
    timer_seconds?: number;
    progress?: number;
    is_completed?: boolean;
  };
  /** the focus-session moment to add (detached session), or null */
  momentDraft: ReturnType<typeof buildSessionMomentDraft> | null;
  /** write for the due-date parent of a due child, or null */
  parentPatch: { id: string; progress: number; is_completed: boolean } | null;
  /** second argument of trackTimerCompleted, or null when nothing is tracked */
  analyticsSource: 'complete' | 'save_continue' | null;
}

/**
 * What PlanView's overlay stop handlers write (onComplete, onSaveAndContinue,
 * onFinishAt, onCancel). Detach rule: the session becomes a moment and the todo
 * keeps no span when progress < 100 / not completed, or when the session ends
 * on a day other than the viewed one.
 */
export function planStop(input: PlanStopInput): PlanStopResult {
  const { kind, todo, workingSec, endedAtISO, viewedDate } = input;
  if (kind === 'cancel') {
    return {
      todoPatch: { timer_started_at: null, timer_ended_at: null },
      momentDraft: null,
      parentPatch: null,
      analyticsSource: null,
    };
  }

  const editedStart = input.startedAtISO && toMs(input.startedAtISO) != null ? input.startedAtISO : null;
  const range = editedStart ? null : inheritedPlanRange(todo);
  const sessionStart = editedStart ?? range?.startISO ?? todo.timer_started_at;
  const endsOnOtherDay = localDayOf(new Date(endedAtISO).getTime()) !== viewedDate;
  const banked = (todo.timer_seconds || 0) + workingSec;

  let finalProgress: number;
  let completed: boolean;
  let detach: boolean;
  if (kind === 'complete') {
    finalProgress = input.progress ?? 100;
    completed = finalProgress >= 100;
    detach = finalProgress < 100 || endsOnOtherDay;
  } else if (kind === 'save_continue') {
    finalProgress = input.progress ?? todo.progress ?? 0;
    completed = false;
    detach = true; // the session is always logged; the todo is never left running
  } else {
    completed = !!input.completed;
    finalProgress = completed ? 100 : (input.progress as number);
    detach = !completed || endsOnOtherDay;
  }

  let todoPatch: PlanStopResult['todoPatch'];
  if (kind === 'save_continue') {
    todoPatch = {
      timer_started_at: null,
      timer_ended_at: endedAtISO,
      timer_seconds: banked,
      progress: finalProgress,
      is_completed: false,
    };
  } else {
    todoPatch = {
      timer_started_at: detach ? null : sessionStart,
      timer_ended_at: detach ? null : endedAtISO,
      timer_seconds: banked,
      ...(kind === 'complete'
        ? { is_completed: completed, progress: finalProgress }
        : { progress: finalProgress, is_completed: completed }),
    };
  }

  // logFocusSessionMoment skips a session with no start or no work
  const momentDraft = detach && sessionStart && workingSec > 0
    ? buildSessionMomentDraft(
        todo,
        sessionStart,
        endedAtISO,
        workingSec,
        extractLeadingEmoji(todo.title),
      )
    : null;

  return {
    todoPatch,
    momentDraft,
    parentPatch: todo.parent_due_id
      ? { id: todo.parent_due_id, progress: finalProgress, is_completed: completed }
      : null,
    analyticsSource: kind === 'save_continue' ? 'save_continue' : 'complete',
  };
}

export type EditedStartResult =
  | { ok: true; startMs: number }
  | { ok: false; reason: 'invalid' | 'too-early' | 'after-end'; earliestMs: number };

/**
 * The earliest start a running session can be moved back to: not past the
 * forgotten-timer cap (a start further back would be auto-stopped at once),
 * and not before the day the session started (its block stays on that day).
 */
export function earliestEditableStart(originalStartMs: number, now: number, capHours = AUTO_STOP_TIMER_HOURS): number {
  const d = new Date(originalStartMs);
  const dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return Math.max(dayStart, now - capHours * 3600_000 + 60_000);
}

/**
 * "I started the timer at 4 but really began at 2": the start a typed HH:mm
 * means. The time is the latest one at or before now (so 23:30 typed just after
 * midnight is yesterday), bounded by `earliestEditableStart`, and it must leave
 * room for the paused time before the end (now unless an end was chosen).
 */
export function resolveEditedStart(input: {
  hm: string;
  originalStartMs: number;
  now: number;
  /** paused time inside the session, ms */
  pausedMs: number;
  /** the session's end when one was chosen; defaults to now */
  endMs?: number | null;
  capHours?: number;
}): EditedStartResult {
  const { hm, originalStartMs, now, pausedMs } = input;
  const earliestMs = earliestEditableStart(originalStartMs, now, input.capHours);
  const m = /^(\d{1,2}):(\d{2})$/.exec(hm.trim());
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return { ok: false, reason: 'invalid', earliestMs };
  const d = new Date(now);
  d.setHours(Number(m[1]), Number(m[2]), 0, 0);
  if (d.getTime() > now) d.setDate(d.getDate() - 1);
  const startMs = d.getTime();
  if (startMs < earliestMs) return { ok: false, reason: 'too-early', earliestMs };
  const endMs = input.endMs ?? now;
  if (startMs + Math.max(0, pausedMs) >= endMs) return { ok: false, reason: 'after-end', earliestMs };
  return { ok: true, startMs };
}

/**
 * The start chips (−1 h, −15, −5, +5 min): the current start moved by
 * `deltaMin`, on the whole minute, with the same bounds as `resolveEditedStart`.
 */
export function shiftEditedStart(input: {
  startMs: number;
  deltaMin: number;
  originalStartMs: number;
  now: number;
  pausedMs: number;
  endMs?: number | null;
  capHours?: number;
}): EditedStartResult {
  const { startMs: from, deltaMin, originalStartMs, now, pausedMs } = input;
  const earliestMs = earliestEditableStart(originalStartMs, now, input.capHours);
  const d = new Date(from + deltaMin * 60_000);
  d.setSeconds(0, 0);
  const startMs = d.getTime();
  if (startMs < earliestMs) return { ok: false, reason: 'too-early', earliestMs };
  const endMs = input.endMs ?? now;
  if (startMs + Math.max(0, pausedMs) >= endMs) return { ok: false, reason: 'after-end', earliestMs };
  return { ok: true, startMs };
}

/**
 * Default end time offered by the "maybe left running" card.
 * Same day: the real current time. A long same-day session is usually real
 * work, so the one-tap default must never shorten it; the user can still type
 * an earlier time. Only a session that crossed midnight (truly forgotten)
 * falls back to its planned end (same start day) or start + defaultSessionSec.
 */
export function suggestForgottenEnd(input: {
  startedAt: number;
  now: number;
  planEndedAtISO?: string | null;
  defaultSessionSec: number;
}): Date {
  const { startedAt, now, planEndedAtISO, defaultSessionSec } = input;
  const startDate = new Date(startedAt);
  if (startDate.toDateString() === new Date(now).toDateString()) return new Date(now);
  const plannedEnd = planEndedAtISO ? new Date(planEndedAtISO) : null;
  if (
    plannedEnd &&
    Number.isFinite(plannedEnd.getTime()) &&
    plannedEnd.getTime() > startedAt &&
    plannedEnd.getTime() < now &&
    plannedEnd.toDateString() === startDate.toDateString()
  ) {
    return plannedEnd;
  }
  return new Date(startedAt + defaultSessionSec * 1000);
}
