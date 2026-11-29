/**
 * The one place a todo's focus timer is stopped.
 *
 * Stopping used to be written out separately in PlanView's overlay and in the
 * global overlay (Index), and the copies had drifted: only one detached a
 * session that ended on another day, only one synced the due-date parent,
 * only one sent analytics, and neither noticed a failed save. Both now call
 * `stop`, which applies the rules pinned in `planStop` (src/lib/focusTimer.ts).
 *
 * Order of writes: the session moment first, then the todo. If the todo were
 * written first and the moment insert failed, the session's start and end
 * would be gone for good; in this order the worst case is a logged session on
 * a todo the database still shows as running.
 */
import { useCallback } from 'react';
import { planStop, togglePause as togglePauseState, type PauseState, type PlanStopKind, type PlanStopResult, type PlanStopTodo } from '@/lib/focusTimer';
import { clearPauseState, getPauseState, setPauseState } from '@/lib/pauseStore';
import { trackTimerCompleted } from '@/lib/coreLoop';

export interface FocusTimerDeps {
  /** the day being viewed, yyyy-MM-dd (a session ending on another day is detached) */
  viewedDate: string;
  isDemo: boolean;
  userId?: string | null;
  /** resolves false when the write did not reach the database */
  updateTodo: (id: string, patch: PlanStopResult['todoPatch'] | { progress: number; is_completed: boolean }) => Promise<boolean | void>;
  /** resolves to the created moment, or nothing when it could not be saved */
  addMoment: (draft: NonNullable<PlanStopResult['momentDraft']>) => Promise<{ id: string } | null | undefined | void>;
  /** called once per stop when any write failed */
  onSaveFailed?: () => void;
}

export interface StopArgs {
  workingSec: number;
  progress?: number | null;
  /** finish_at only */
  completed?: boolean;
  /** defaults to now */
  endedAtISO?: string;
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
}

export function useFocusTimer(deps: FocusTimerDeps) {
  const { viewedDate, isDemo, userId, updateTodo, addMoment, onSaveFailed } = deps;

  const stop = useCallback(async (kind: PlanStopKind, todo: PlanStopTodo, args: StopArgs): Promise<StopResult> => {
    const endedAtISO = args.endedAtISO ?? new Date().toISOString();
    const plan = planStop({
      kind,
      todo,
      workingSec: args.workingSec,
      progress: args.progress,
      completed: args.completed,
      endedAtISO,
      viewedDate,
    });

    clearPauseState(todo.id);
    if (plan.analyticsSource && !isDemo && userId) {
      trackTimerCompleted(userId, plan.analyticsSource, args.workingSec);
    }

    let saved = true;
    let momentId: string | null = null;
    try {
      if (plan.momentDraft) {
        const created = await addMoment(plan.momentDraft);
        momentId = created && typeof created === 'object' && 'id' in created ? created.id : null;
        if (!momentId) saved = false;
      }
      if ((await updateTodo(todo.id, plan.todoPatch)) === false) saved = false;
      if (plan.parentPatch) {
        const { id, ...patch } = plan.parentPatch;
        if ((await updateTodo(id, patch)) === false) saved = false;
      }
    } catch {
      saved = false;
    }
    if (!saved) onSaveFailed?.();

    return {
      momentId,
      workingSec: args.workingSec,
      completed: !!plan.todoPatch.is_completed,
      detached: !!plan.momentDraft,
      saved,
    };
  }, [viewedDate, isDemo, userId, updateTodo, addMoment, onSaveFailed]);

  /** Pause or resume; persisted and broadcast to every view by the pause store. */
  const togglePause = useCallback((todoId: string, now: number = Date.now()) => {
    setPauseState(todoId, togglePauseState(getPauseState(todoId), now));
  }, []);

  const setPause = useCallback((todoId: string, state: PauseState) => {
    setPauseState(todoId, state);
  }, []);

  return { stop, togglePause, setPause };
}
