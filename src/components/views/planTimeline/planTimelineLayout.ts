import { computeFreeRegions } from '@/lib/freeRegions';
import { planAutoSchedule, type AutoScheduleResult, type ScheduleLane } from '@/lib/autoSchedule';
import type { SchedulingHistory } from '@/hooks/useSchedulingHistory';
import type { Todo } from '@/hooks/useTodos';
import { todoIdFromBlockId, type TimeBlock } from './planTimelinePrimitives';

export interface SessionContinuation {
  downHeight: number;
  gapMin: number;
  gapStartMin: number;
  gapEndMin: number;
}

/** Axis start: extends upward only when a live cross-midnight tail has a negative startMin. */
export function computeAxisStartMin(
  planBlocks: TimeBlock[],
  wakeTotalMin: number,
  axisLeadMin: number,
): number {
  let earliestNeg = 0;
  for (const b of planBlocks) {
    if (!b.continuedFromPrevDay) continue;
    if (b.startMin < earliestNeg) earliestNeg = b.startMin;
  }
  if (earliestNeg >= 0) return wakeTotalMin;
  const leadNeeded = Math.min(axisLeadMin, Math.abs(earliestNeg) + 15);
  return -leadNeeded;
}

/** For each resumable todo, the timeline block the user should continue from. */
export function computeResumePointerBlockIds(
  sortedPlanBlocks: TimeBlock[],
  todos: Todo[],
  nowMin: number,
): Set<string> {
  const ids = new Set<string>();
  const byTodo = new Map<string, TimeBlock[]>();
  for (const block of sortedPlanBlocks) {
    if (block.source !== 'todo' || block.isCompleted) continue;
    const parentId = todoIdFromBlockId(block.id);
    const todo = todos.find(td => td.id === parentId);
    if (!todo || todo.is_completed) continue;
    const progress = todo.progress ?? 0;
    const canResume =
      (todo.timer_seconds || 0) > 0 &&
      !!todo.timer_ended_at &&
      !todo.timer_started_at &&
      progress > 0 &&
      progress < 100;
    if (!canResume) continue;
    const list = byTodo.get(parentId) ?? [];
    list.push(block);
    byTodo.set(parentId, list);
  }
  for (const blocks of byTodo.values()) {
    // Prefer the parked plan shell / plan-bearing block — that's "where to
    // continue", not a prior focus-session moment or a live strip.
    const preferred = blocks.filter(b => b.id.startsWith('plan-') || b.planStartMin != null);
    const pool = preferred.length > 0 ? preferred : blocks;
    const upcoming = pool
      .filter(b => b.endMin > nowMin)
      .sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);
    const target = upcoming[0] ?? [...pool].sort((a, b) => b.startMin - a.startMin)[0];
    if (target) ids.add(target.id);
  }
  return ids;
}

/** Gaps between sessions of the same task (or same title), keyed by the earlier block id. */
export function computeSessionContinuationMap(
  positioned: ReadonlyArray<{ block: TimeBlock }>,
  minToY: (minute: number) => number,
  todos: Todo[],
): Map<string, SessionContinuation> {
  const grouped = new Map<string, Array<{
    id: string;
    startMin: number;
    endMin: number;
  }>>();

  // Two tasks with the same name ("Tech screen" added again later) are one
  // piece of work to the user, so their sessions share one chain.
  const titleKeyByTodoId = new Map(
    todos.map(td => [td.id, td.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')]),
  );
  const chainKeyOf = (key: string) => {
    const titleKey = key.startsWith('todo-session:')
      ? titleKeyByTodoId.get(key.slice('todo-session:'.length))
      : undefined;
    return titleKey ? `todo-title:${titleKey}` : key;
  };

  positioned.forEach(({ block }) => {
    if (!block.sessionGroupKey) return;
    const startMin = block.actualStartMin ?? block.startMin;
    const endMin = block.actualEndMin ?? block.endMin;
    const chainKey = chainKeyOf(block.sessionGroupKey);
    if (!grouped.has(chainKey)) grouped.set(chainKey, []);
    grouped.get(chainKey)!.push({ id: block.id, startMin, endMin });
  });

  const map = new Map<string, SessionContinuation>();

  grouped.forEach(items => {
    items.sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);
    for (let i = 0; i < items.length - 1; i += 1) {
      const current = items[i];
      const next = items[i + 1];
      const gapMin = next.startMin - current.endMin;
      // Same task (or same title) is one piece of work: connect it however far
      // apart the sessions are, so a plan at noon and a timer at 8pm read as one.
      if (gapMin <= 0) continue;
      map.set(current.id, {
        downHeight: Math.max(8, minToY(next.startMin) - minToY(current.endMin)),
        gapMin,
        gapStartMin: current.endMin,
        gapEndMin: next.startMin,
      });
    }
  });

  return map;
}

/** Free-time gap pills must not stack on same-session continuation chrome. */
export function computeSessionGapRanges(
  sessionContinuationMap: Map<string, SessionContinuation>,
): Array<{ startMin: number; endMin: number }> {
  return [...sessionContinuationMap.values()].map(s => ({
    startMin: s.gapStartMin,
    endMin: s.gapEndMin,
  }));
}

export interface BuildSuggestionsInput {
  sortedPlanBlocks: TimeBlock[];
  unscheduledTodos: Todo[];
  overrides: Record<string, ScheduleLane>;
  dayStartMin: number;
  dayEndMin: number;
  isViewingToday: boolean;
  nowMin: number;
  schedulingHistory: SchedulingHistory;
  /** Today as yyyy-MM-dd (due-date ranking) and the UI language for reasons. */
  today?: string;
  lang?: string;
}

/** Ghost auto-plan suggestions for unscheduled todos in the day's free regions. */
export function computeSuggestions(input: BuildSuggestionsInput): AutoScheduleResult {
  const {
    sortedPlanBlocks, unscheduledTodos, overrides, dayStartMin, dayEndMin,
    isViewingToday, nowMin, schedulingHistory, today, lang,
  } = input;
  const free = computeFreeRegions(
    sortedPlanBlocks.map(b => ({ startMin: b.startMin, endMin: b.endMin })),
    {
      dayStart: dayStartMin,
      dayEnd: dayEndMin,
      minGapMin: 5,
      nowMin: isViewingToday ? nowMin : undefined,
    },
  );
  return planAutoSchedule(
    unscheduledTodos.map(t => ({
      id: t.id,
      title: t.title,
      tags: t.tags,
      time_segment: t.time_segment,
      due_date: t.due_date,
    })),
    free,
    {
      dayStart: dayStartMin,
      dayEnd: dayEndMin,
      laneOverrides: overrides,
      history: schedulingHistory.durations,
      profile: schedulingHistory.profile,
      nowMin: isViewingToday ? nowMin : undefined,
      today,
      lang,
    },
  );
}

/** Parses "H:MM" / "HH:MM" into minutes since midnight, or null when invalid. */
export function parseHHMM(value: string): number | null {
  const match = value.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

/**
 * How much of a planned slot the clock has already passed, 0–1. A day before
 * today counts as fully passed, a day after today as not started (its drawing
 * clock is pinned to the end of the day, which must not paint it as elapsed).
 * The Plan timeline fills a not-yet-logged plan frame up to this fraction so a
 * slot whose time has come reads as filled, the same way Recap moments fill.
 */
export function planElapsedFraction(args: {
  viewingDate: string;
  today: string;
  planStartMin: number;
  planEndMin: number;
  nowMin: number;
}): number {
  if (args.viewingDate < args.today) return 1;
  if (args.viewingDate > args.today) return 0;
  const span = args.planEndMin - args.planStartMin;
  if (span <= 0) return args.nowMin >= args.planEndMin ? 1 : 0;
  return Math.min(1, Math.max(0, (args.nowMin - args.planStartMin) / span));
}
