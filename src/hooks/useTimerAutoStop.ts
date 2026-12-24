/**
 * Forgotten-timer guard, mounted once by Index so it runs on every page.
 *
 * A focus timer running 8h+ was almost certainly left on, and a break of 30m+
 * means the session is over (it ends where the break began). planAutoStop
 * (src/lib/focusTimer.ts) closes the session at the last real work (the pause,
 * if paused) with at most 8h of work. It is stored the same way as "Save and
 * continue": one session moment, the total banked on the task, the task left
 * open. Runs on load and every minute, so a timer left on while the app was
 * closed is caught the next time it opens.
 */
import { useCallback, useEffect, useRef } from 'react';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { AUTO_STOP_TIMER_HOURS, LONG_BREAK_MINUTES, inheritedPlanRange, planAutoStop, shouldApplyAutoStop } from '@/lib/focusTimer';
import { clearPauseState, getPauseState } from '@/lib/pauseStore';
import { trackTimerCompleted } from '@/lib/coreLoop';
import { extractLeadingEmoji } from '@/lib/emoji';
import { focusSessionMomentId } from '@/lib/writeSafety';
import { saveAutoStopNotice } from '@/lib/autoStopNotice';
import type { Todo } from '@/hooks/useTodos';

/** Fired on window after a timer is auto-stopped, so a mounted view can drop its local timer UI state. */
export const TIMER_AUTO_STOPPED_EVENT = 'eol:timer-auto-stopped';

export interface TimerAutoStopDeps {
  /** every loaded todo that might hold a running timer (today's and the previous day's) */
  todos: Todo[];
  isDemo: boolean;
  userId?: string | null;
  lang: string;
  updateTodo: (id: string, patch: Partial<Todo>) => Promise<boolean | void>;
  addMoment: (draft: {
    id?: string;
    date?: string;
    text?: string;
    emoji?: string;
    photos: string[];
    tags?: string[];
    timer_started_at?: string | null;
    timer_ended_at?: string | null;
    timer_seconds?: number | null;
  }) => Promise<unknown>;
}

export function useTimerAutoStop({ todos, isDemo, userId, lang, updateTodo, addMoment }: TimerAutoStopDeps) {
  const autoStoppedRef = useRef<Set<string>>(new Set());

  const logFocusSessionMoment = useCallback(async (todo: Todo, workingSec: number, endedAtISO: string) => {
    if (!todo.timer_started_at || workingSec <= 0) return;
    const inherited = inheritedPlanRange(todo);
    const sessionStartISO = inherited?.startISO ?? todo.timer_started_at;
    // Bucket the moment on the day the session actually STARTED, not the day
    // currently being viewed. Otherwise a timer forgotten overnight (started
    // yesterday, closed today) lands on today and shows as a phantom block.
    const sessionStartMs = new Date(sessionStartISO).getTime();
    const sessionDate = Number.isFinite(sessionStartMs)
      ? format(new Date(sessionStartMs), 'yyyy-MM-dd')
      : undefined;
    await addMoment({
      ...(isDemo ? {} : { id: await focusSessionMomentId(todo.id, sessionStartISO) }),
      ...(sessionDate ? { date: sessionDate } : {}),
      text: todo.title,
      emoji: extractLeadingEmoji(todo.title),
      photos: [],
      tags: ['focus-session', `todo-session:${todo.id}`, ...(todo.tags || [])],
      timer_started_at: sessionStartISO,
      timer_ended_at: endedAtISO,
      timer_seconds: workingSec,
    });
  }, [addMoment, isDemo]);

  useEffect(() => {
    if (isDemo) return;
    const check = () => {
      const now = Date.now();
      for (const todo of todos) {
        if (autoStoppedRef.current.has(todo.id)) continue;
        const plan = planAutoStop(todo, getPauseState(todo.id), now);
        if (!plan) continue;
        autoStoppedRef.current.add(todo.id);
        void (async () => {
          // This tab's copy of the todo can be stale (a sleeping tab, another
          // device restarted the timer): re-read the row, and write only if it
          // is still the same running session.
          const snapStart = todo.timer_started_at;
          const { data: fresh } = await supabase
            .from('todos')
            .select('id,timer_started_at,timer_ended_at,timer_seconds')
            .eq('id', todo.id)
            .maybeSingle();
          if (!shouldApplyAutoStop(fresh, snapStart)) return;
          const { data: matched, error } = await supabase
            .from('todos')
            .update({ timer_started_at: null, timer_ended_at: plan.endISO, timer_seconds: plan.totalSec })
            .eq('id', todo.id)
            .eq('timer_started_at', snapStart!)
            .is('timer_ended_at', null)
            .select('id');
          if (error || !matched || matched.length === 0) return;
          if (userId) trackTimerCompleted(userId, plan.reason === 'long-break' ? 'auto_stop_long_break' : 'auto_stop_forgotten', plan.sessionSec);
          clearPauseState(todo.id);
          // Lets the task row say it was auto-stopped and show what it logged.
          saveAutoStopNotice(todo.id, { endISO: plan.endISO, sessionSec: plan.sessionSec });
          window.dispatchEvent(new CustomEvent(TIMER_AUTO_STOPPED_EVENT, { detail: { id: todo.id } }));
          await logFocusSessionMoment(todo, plan.sessionSec, plan.endISO);
          // The row is already stopped; this brings the Index lists in line.
          await updateTodo(todo.id, {
            timer_started_at: null,
            timer_ended_at: plan.endISO,
            timer_seconds: plan.totalSec,
          });
          const h = Math.floor(plan.sessionSec / 3600);
          const m = Math.floor((plan.sessionSec % 3600) / 60);
          const logged = h > 0 ? `${h}h ${m}m` : `${m}m`;
          const endedAt = format(new Date(plan.endISO), 'HH:mm');
          toast(
            plan.reason === 'long-break'
              ? (lang === 'zh'
                ? `「${todo.title}」休息超过 ${LONG_BREAK_MINUTES} 分钟，这段在 ${endedAt} 结束，记了 ${logged}。`
                : `"${todo.title}": the break ran past ${LONG_BREAK_MINUTES} min, so this session ended at ${endedAt} with ${logged} of focus.`)
              : (lang === 'zh'
                ? `「${todo.title}」的计时开了超过 ${AUTO_STOP_TIMER_HOURS} 小时，已自动停止，记了 ${logged}。可以在时间轴上调整。`
                : `"${todo.title}" was left running over ${AUTO_STOP_TIMER_HOURS}h. It was stopped and logged as ${logged}; adjust it on the timeline.`),
            { duration: 10000 },
          );
        })();
      }
    };
    check();
    const id = window.setInterval(check, 60_000);
    return () => window.clearInterval(id);
  }, [todos, isDemo, lang, userId, updateTodo, logFocusSessionMoment]);
}
