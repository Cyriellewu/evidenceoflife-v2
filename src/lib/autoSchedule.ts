// Suggestion-based auto-scheduling.
//
// Turns a pile of unscheduled todos into concrete timeline placements the user
// can preview, accept, or drag. This is intentionally rule-based (Phase 1): the
// only "preference" signals are the task's own time_segment and its historical
// real duration. It never mutates data — it returns Suggestions the UI paints as
// ghost blocks and only commits on explicit accept.
//
// Two lanes model the user's "I do many little things at once" reality:
//   - focus:      exclusive. Consumes free space; deep work, meetings, writing.
//   - background: can overlap existing blocks; laundry, downloads, errands.

import { inferWorkType } from '@/lib/workType';
import type { FreeRegion } from '@/lib/freeRegions';
import { resolveSegment, type SchedulingProfile } from '@/lib/schedulingProfile';

export type ScheduleLane = 'focus' | 'background';

export interface SchedulableTodo {
  id: string;
  title: string;
  tags?: string[];
  time_segment?: 'morning' | 'afternoon' | 'evening' | 'anytime' | string | null;
  /** yyyy-MM-dd deadline, when the task has one. */
  due_date?: string | null;
  /** The task's own time estimate in minutes, when it carries one. */
  estimate_min?: number | null;
  /** Explicit importance, higher = more important. Optional. */
  priority?: number | null;
}

/** Minimal shape of a past todo used to learn real durations. */
export interface DurationHistoryRow {
  title: string;
  tags?: string[] | null;
  timer_seconds?: number | null;
}

export interface Suggestion {
  todoId: string;
  title: string;
  startMin: number;
  endMin: number;
  lane: ScheduleLane;
  /** Short human reason in the UI language, e.g. "due today · your usual 40 min". */
  reason: string;
}

export interface UnfitTask {
  todoId: string;
  title: string;
}

export interface AutoScheduleResult {
  suggestions: Suggestion[];
  /** Tasks that could not be placed today (no room, or beyond the 80% budget). */
  unfit: UnfitTask[];
}

export interface AutoScheduleOptions {
  /** Usable day bounds in minutes (wake / bedtime). */
  dayStart: number;
  dayEnd: number;
  /** Past todos for median-duration learning. Optional. */
  history?: DurationHistoryRow[];
  /** Snap placements to this grid (minutes). Default 5. */
  snapMin?: number;
  /** Clamp any single placement to at most this long. Default 120. */
  maxDurationMin?: number;
  /** Per-todo lane override (user toggled focus↔background in the preview). */
  laneOverrides?: Record<string, ScheduleLane>;
  /** Learned habit profile (Phase 2). Fills in a preferred segment for tasks
   *  the user left as "anytime", based on when they historically did that kind
   *  of work. Optional — omit for pure rule-based (Phase 1) behaviour. */
  profile?: SchedulingProfile;
  /** Live "now" (minutes) when planning today: nothing is placed before it. */
  nowMin?: number;
  /** Today as yyyy-MM-dd, so due dates can be ranked and explained. */
  today?: string;
  /** Language of the reason strings. Default 'en'. */
  lang?: 'en' | 'zh' | string;
}

const DEFAULT_DURATION_MIN = 25;
/** Share of the remaining free time the planner is willing to fill. */
const FILL_BUDGET = 0.8;
const BUFFER_SHORT_MIN = 5;
const BUFFER_LONG_MIN = 10;
const LONG_BLOCK_MIN = 45;
const BREAK_AFTER_FOCUS_MIN = 90;
const BREAK_MIN = 15;

const SEG_BOUNDS: Record<string, [number, number]> = {
  morning: [0, 12 * 60],
  afternoon: [12 * 60, 18 * 60],
  evening: [18 * 60, 24 * 60],
};

const normKey = (title: string, tags?: string[] | null) => {
  const tag = (tags && tags[0]) || '';
  return `${tag}::${title.trim().toLowerCase()}`;
};

const median = (nums: number[]): number => {
  if (!nums.length) return NaN;
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

/**
 * Preferred time window for a task, intersected with the usable day.
 * `anytime` (or unknown) → the whole day.
 */
export function segmentWindow(
  timeSegment: string | null | undefined,
  dayStart: number,
  dayEnd: number,
): [number, number] {
  const bounds = timeSegment ? SEG_BOUNDS[timeSegment] : undefined;
  if (!bounds) return [dayStart, dayEnd];
  return [Math.max(dayStart, bounds[0]), Math.min(dayEnd, bounds[1])];
}

export type DurationSource = 'estimate' | 'history' | 'default';

/**
 * Estimate how long a task takes and where the number came from: the task's
 * own estimate, else the median of the user's real durations for the same
 * tag+title (or same tag, 3+ samples), else a flat 25 minutes.
 */
export function estimateDuration(
  todo: SchedulableTodo,
  history?: DurationHistoryRow[],
): { min: number; source: DurationSource } {
  if (todo.estimate_min && todo.estimate_min > 0) {
    return { min: Math.round(todo.estimate_min), source: 'estimate' };
  }
  if (history && history.length) {
    const meaningful = history.filter(h => (h.timer_seconds || 0) >= 60);
    const key = normKey(todo.title, todo.tags);
    const exact = meaningful
      .filter(h => normKey(h.title, h.tags) === key)
      .map(h => (h.timer_seconds as number) / 60);
    if (exact.length) return { min: Math.round(median(exact)), source: 'history' };

    const tag = todo.tags?.[0];
    if (tag) {
      const sameTag = meaningful
        .filter(h => (h.tags?.[0] || '') === tag)
        .map(h => (h.timer_seconds as number) / 60);
      if (sameTag.length >= 3) return { min: Math.round(median(sameTag)), source: 'history' };
    }
  }
  return { min: DEFAULT_DURATION_MIN, source: 'default' };
}

export function estimateDurationMin(
  todo: SchedulableTodo,
  history?: DurationHistoryRow[],
): number {
  return estimateDuration(todo, history).min;
}

/** Deep work is exclusive; lighter work can run in the background. */
export function inferLane(todo: SchedulableTodo): ScheduleLane {
  const wt = inferWorkType({ title: todo.title, tags: todo.tags });
  return wt === 'errand' || wt === 'recovery' ? 'background' : 'focus';
}

const snap = (min: number, step: number) => Math.round(min / step) * step;
const snapUp = (min: number, step: number) => Math.ceil(min / step) * step;

const dayDiff = (due: string, today: string): number =>
  Math.round((Date.parse(`${due}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);

function dueReason(due: string | null | undefined, today: string | undefined, zh: boolean): string | null {
  if (!due || !today) return null;
  const d = dayDiff(due, today);
  if (Number.isNaN(d)) return null;
  if (d < 0) return zh ? '已逾期' : 'overdue';
  if (d === 0) return zh ? '今天截止' : 'due today';
  if (d === 1) return zh ? '明天截止' : 'due tomorrow';
  return null;
}

const LUNCH_START = 12 * 60;

/**
 * Plan unscheduled todos into the day's free time and report what did not fit.
 *
 * Order: overdue / due today, then due soonest, then explicit priority, then
 * shorter first (quick wins), otherwise the caller's order. Nothing lands before
 * `nowMin`; focus blocks get a 5–10 min buffer and a 15 min break after ~90 min
 * of back-to-back focus; focus stops at ~80% of the free time. Background tasks
 * may overlap existing blocks but never each other.
 */
export function planAutoSchedule(
  unscheduled: SchedulableTodo[],
  freeRegions: FreeRegion[],
  opts: AutoScheduleOptions,
): AutoScheduleResult {
  const {
    dayStart, dayEnd, history, snapMin = 5, maxDurationMin = 120,
    laneOverrides, profile, nowMin, today, lang,
  } = opts;
  const zh = lang === 'zh';
  const earliest = nowMin != null ? snapUp(Math.max(dayStart, nowMin), snapMin) : dayStart;

  // Mutable free spans the focus lane consumes. `chain` = minutes of focus
  // already stacked at the head of the span (drives the 90 min break rule).
  const spans = freeRegions
    .map(r => ({ startMin: Math.max(r.startMin, earliest), endMin: r.endMin, chain: 0 }))
    .filter(r => r.endMin - r.startMin >= snapMin)
    .sort((a, b) => a.startMin - b.startMin);
  const budget = Math.floor(FILL_BUDGET * spans.reduce((n, r) => n + (r.endMin - r.startMin), 0));
  let focusUsed = 0;

  const bgPlaced: Array<{ startMin: number; endMin: number }> = [];

  const ranked = unscheduled
    .map((todo, index) => ({
      todo,
      index,
      dur: estimateDuration(todo, history),
    }))
    .sort((a, b) => {
      const da = a.todo.due_date || '9999-12-31';
      const db = b.todo.due_date || '9999-12-31';
      if (da !== db) return da < db ? -1 : 1;
      const pa = a.todo.priority ?? 0;
      const pb = b.todo.priority ?? 0;
      if (pa !== pb) return pb - pa;
      if (a.dur.min !== b.dur.min) return a.dur.min - b.dur.min;
      return a.index - b.index;
    });

  const suggestions: Suggestion[] = [];
  const unfit: UnfitTask[] = [];

  for (const { todo, dur: est } of ranked) {
    const lane = laneOverrides?.[todo.id] ?? inferLane(todo);
    const dur = Math.max(snapMin, snap(Math.min(est.min, maxDurationMin), snapMin));
    const learnedSeg = resolveSegment(todo, profile);
    const effectiveSeg = learnedSeg ?? todo.time_segment ?? null;
    const [rawStart, winEnd] = segmentWindow(effectiveSeg, dayStart, dayEnd);
    const winStart = Math.max(rawStart, earliest);
    const skip = () => unfit.push({ todoId: todo.id, title: todo.title });
    if (winEnd - winStart < dur) { skip(); continue; }

    const isLearned = !!learnedSeg && !SEG_BOUNDS[todo.time_segment as string];

    const buildReason = (start: number, end: number): string => {
      const parts: string[] = [];
      const due = dueReason(todo.due_date, today, zh);
      if (due) parts.push(due);
      else if ((todo.priority ?? 0) > 0) parts.push(zh ? '优先级高' : 'high priority');
      if (lane === 'background') {
        parts.push(zh ? '可并行' : 'runs alongside');
      } else if (SEG_BOUNDS[effectiveSeg as string]) {
        const names = zh
          ? { morning: '上午', afternoon: '下午', evening: '晚上' }
          : { morning: 'morning', afternoon: 'afternoon', evening: 'evening' };
        const seg = names[effectiveSeg as 'morning'];
        parts.push(isLearned ? (zh ? `你通常在${seg}做` : `you usually do this in the ${seg}`) : seg);
      } else if (start < LUNCH_START && end <= LUNCH_START) {
        parts.push(zh ? '午饭前能做完' : 'fits before lunch');
      }
      const m = end - start;
      if (est.source === 'history') parts.push(zh ? `你平时约 ${m} 分钟` : `your usual ${m} min`);
      else if (est.source === 'estimate') parts.push(zh ? `预计 ${m} 分钟` : `${m} min estimate`);
      else parts.push(zh ? `约 ${m} 分钟` : `~${m} min`);
      return parts.join(' · ');
    };

    if (lane === 'focus') {
      if (focusUsed + dur > budget) { skip(); continue; }
      let placed = false;
      for (let i = 0; i < spans.length; i += 1) {
        const span = spans[i];
        const start = snapUp(Math.max(span.startMin, winStart), snapMin);
        const end = start + dur;
        if (end > Math.min(span.endMin, winEnd)) continue;
        suggestions.push({
          todoId: todo.id, title: todo.title, startMin: start, endMin: end, lane,
          reason: buildReason(start, end),
        });
        focusUsed += dur;
        const chain = (start === span.startMin ? span.chain : 0) + dur;
        const gap = chain >= BREAK_AFTER_FOCUS_MIN
          ? BREAK_MIN
          : (dur >= LONG_BLOCK_MIN ? BUFFER_LONG_MIN : BUFFER_SHORT_MIN);
        // Keep the unused lead-in as its own span so later tasks can use it.
        if (start - span.startMin >= snapMin) {
          spans.splice(i, 0, { startMin: span.startMin, endMin: start - BUFFER_SHORT_MIN, chain: span.chain });
          i += 1;
        }
        const target = spans[i];
        target.startMin = snapUp(end + gap, snapMin);
        target.chain = chain >= BREAK_AFTER_FOCUS_MIN ? 0 : chain;
        placed = true;
        break;
      }
      if (!placed) skip();
    } else {
      // Background: earliest slot in the window (never in the past) that does not
      // collide with another background task; may sit over existing blocks.
      let start = snapUp(winStart, snapMin);
      for (const b of [...bgPlaced].sort((x, y) => x.startMin - y.startMin)) {
        if (start < b.endMin && start + dur > b.startMin) start = snapUp(b.endMin, snapMin);
      }
      const end = start + dur;
      if (end > winEnd) { skip(); continue; }
      suggestions.push({
        todoId: todo.id, title: todo.title, startMin: start, endMin: end, lane,
        reason: buildReason(start, end),
      });
      bgPlaced.push({ startMin: start, endMin: end });
    }
  }

  return { suggestions, unfit };
}

/** Suggestions only; see planAutoSchedule for the list of tasks that did not fit. */
export function autoSchedule(
  unscheduled: SchedulableTodo[],
  freeRegions: FreeRegion[],
  opts: AutoScheduleOptions,
): Suggestion[] {
  return planAutoSchedule(unscheduled, freeRegions, opts).suggestions;
}
