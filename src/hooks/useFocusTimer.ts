/**
 * The one place a todo's focus timer is stopped.
 *
 * Stopping used to be written out separately in PlanView's overlay and in the
 * global overlay (Index), and the copies had drifted: only one detached a
 * session that ended on another day, only one synced the due-date parent,
 * only one sent analytics, and neither noticed a failed save. Both now call
 * `stop`, which applies the rules pinned in `planStop` (src/lib/focusTimer.ts).
 *
 * Order of writes (guarded, the app's path): the todo first, as a conditional write (same
 * timer_started_at, timer_ended_at still null). If another tab, device or the
 * Claude connector already stopped or restarted the session, nothing is
 * written, the todos are refetched silently, and no session moment is added.
 * Then the session moment, with a deterministic id so a retry or a second
 * writer lands on one row (a unique violation counts as already written).
 * Without a guard the old order applies: moment first, then the todo.
 */
import { useCallback } from 'react';
import { planStop, togglePause as togglePauseState, workEndMs, type PauseState, type PlanStopKind, type PlanStopResult, type PlanStopTodo } from '@/lib/focusTimer';
import { clearPauseState, getPauseState, setPauseState } from '@/lib/pauseStore';
import { trackTimerCompleted } from '@/lib/coreLoop';
import { focusSessionMomentId } from '@/lib/writeSafety';
import type { GuardedStopResult } from '@/lib/guardedTimerWrite';

export interface FocusTimerDeps {
  /** the day being viewed, yyyy-MM-dd (a session ending on another day is detached) */
  viewedDate: string;
  isDemo: boolean;
  userId?: string | null;
  /** resolves false when the write did not reach the database */
  updateTodo: (id: string, patch: PlanStopResult['todoPatch'] | { progress: number; is_completed: boolean }) => Promise<boolean | void>;
  /**
   * Conditional stop write: applies only while the row is still the running
   * session starting at `snapStart`. Optional; without it the stop is a plain update.
   */
  stopTimerGuarded?: (id: string, snapStart: string, patch: PlanStopResult['todoPatch']) => Promise<GuardedStopResult>;
  /** resolves to the created moment, or nothing when it could not be saved */
  addMoment: (draft: NonNullable<PlanStopResult['momentDraft']> & { id?: string }) => Promise<{ id: string } | null | undefined | void>;
  /** called once per stop when any write failed */
  onSaveFailed?: () => void;
}

export interface StopArgs {
  workingSec: number;
  progress?: number | null;
  /** finish_at only */
  completed?: boolean;
  /** defaults to now, or to the moment the current pause began */
  endedAtISO?: string;
  /** a start the person corrected by hand; the guard still matches the saved start */
  startedAtISO?: string | null;
}

export interface StopResult {
  /** the focus-session moment created for a detached session, if any */
  momentId: string | null;
  workingSec: number;
  completed: boolean;
  /** the session was logged as its own moment and the todo keeps no span */
  detached: boolean;
  /** every write reached the database */
  saved: boolean;
  /** another tab/device had already stopped or restarted this session; nothing was written */
  stale?: boolean;
}

export function useFocusTimer(deps: FocusTimerDeps) {
  const { viewedDate, isDemo, userId, updateTodo, stopTimerGuarded, addMoment, onSaveFailed } = deps;

  const stop = useCallback(async (kind: PlanStopKind, todo: PlanStopTodo, args: StopArgs): Promise<StopResult> => {
    // Finishing while paused ends the session when the break began, not now
    // (the worked seconds already leave the break out).
    const startMs = todo.timer_started_at ? new Date(todo.timer_started_at).getTime() : NaN;
    const endedAtISO = args.endedAtISO ?? new Date(
      Number.isFinite(startMs) ? workEndMs(getPauseState(todo.id), startMs, Date.now()) : Date.now(),
    ).toISOString();
    const plan = planStop({
      kind,
      todo,
      workingSec: args.workingSec,
      progress: args.progress,
      completed: args.completed,
      endedAtISO,
      viewedDate,
      startedAtISO: args.startedAtISO,
    });

    clearPauseState(todo.id);

    // The conditional write only applies to a session that is running in the
    // snapshot; anything else (nothing to stop) keeps the plain update.
    const snapStart = todo.timer_started_at && !todo.timer_ended_at ? todo.timer_started_at : null;
    const guarded = !!stopTimerGuarded && !!snapStart;

    let saved = true;
    let momentId: string | null = null;
    const writeMoment = async () => {
      if (!plan.momentDraft) return;
      const id = isDemo ? undefined : await focusSessionMomentId(todo.id, plan.momentDraft.timer_started_at);
      const created = await addMoment(id ? { ...plan.momentDraft, id } : plan.momentDraft);
      momentId = created && typeof created === 'object' && 'id' in created ? created.id : null;
      if (!momentId) saved = false;
    };
    try {
      if (guarded) {
        const result = await stopTimerGuarded!(todo.id, snapStart!, plan.todoPatch);
        if (result === 'stale') {
          // Someone else already stopped or restarted it: no moment, no analytics, no parent write.
          return { momentId: null, workingSec: args.workingSec, completed: false, detached: false, saved: true, stale: true };
        }
        if (result === 'error') saved = false;
        else await writeMoment();
      } else {
        // Plain path (no guard available): moment first, then the todo.
        await writeMoment();
        if ((await updateTodo(todo.id, plan.todoPatch)) === false) saved = false;
      }
      if (plan.parentPatch) {
        const { id, ...patch } = plan.parentPatch;
        if ((await updateTodo(id, patch)) === false) saved = false;
      }
    } catch {
      saved = false;
    }
    if (plan.analyticsSource && !isDemo && userId) {
      trackTimerCompleted(userId, plan.analyticsSource, args.workingSec);
    }
    if (!saved) onSaveFailed?.();

    return {
      momentId,
      workingSec: args.workingSec,
      completed: !!plan.todoPatch.is_completed,
      detached: !!plan.momentDraft,
      saved,
    };
  }, [viewedDate, isDemo, userId, updateTodo, stopTimerGuarded, addMoment, onSaveFailed]);

  /** Pause or resume; persisted and broadcast to every view by the pause store. */
  const togglePause = useCallback((todoId: string, now: number = Date.now()) => {
    setPauseState(todoId, togglePauseState(getPauseState(todoId), now));
  }, []);

  const setPause = useCallback((todoId: string, state: PauseState) => {
    setPauseState(todoId, state);
  }, []);

  return { stop, togglePause, setPause };
}
