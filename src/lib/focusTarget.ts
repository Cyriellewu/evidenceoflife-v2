/**
 * "About how long?": the approximate length a focus session aims for, and how
 * the timer's tree grows toward it (learned from Forest's planting ritual,
 * without its dead tree). Pure helpers; the per-session choice lives in
 * `focusTargetStore.ts`.
 *
 * - The target is optional. `null` means "open": the tree grows on the usual
 *   25-minute rhythm and nothing is ever "early" or "over".
 * - Growth = elapsed ÷ target. The tree is complete exactly at the target.
 * - Running past the target is fine: "+12m", and after half as long again a
 *   small second sprout appears. Ending early keeps the stage reached; a tree
 *   never dies or withers.
 */

/** Minutes offered as one-tap chips when a timer starts. */
export const TARGET_CHOICES_MIN = [15, 25, 45, 60] as const;

/** The usual Pomodoro rhythm: the default target and the open timer's reference. */
export const DEFAULT_TARGET_MIN = 25;

const MIN_PLANNED_MIN = 5;
const MAX_PLANNED_MIN = 180;

/** A task's planned length in minutes (from its plan slot), rounded to 5, or null. */
export function plannedMinutes(todo: { plan_started_at?: string | null; plan_ended_at?: string | null }): number | null {
  if (!todo.plan_started_at || !todo.plan_ended_at) return null;
  const ms = new Date(todo.plan_ended_at).getTime() - new Date(todo.plan_started_at).getTime();
  if (!Number.isFinite(ms)) return null;
  const min = Math.round(ms / 60000 / 5) * 5;
  if (min < MIN_PLANNED_MIN || min > MAX_PLANNED_MIN) return null;
  return min;
}

/** The target a session starts with: the task's planned length, else 25 min. */
export function defaultTargetMin(todo: { plan_started_at?: string | null; plan_ended_at?: string | null }): number {
  return plannedMinutes(todo) ?? DEFAULT_TARGET_MIN;
}

/** The chips to show: the standard four plus the task's own planned length. */
export function targetChoices(todo: { plan_started_at?: string | null; plan_ended_at?: string | null }): number[] {
  const planned = plannedMinutes(todo);
  const set = new Set<number>(TARGET_CHOICES_MIN);
  if (planned != null) set.add(planned);
  return [...set].sort((a, b) => a - b);
}

export interface FocusGrowth {
  /** 0..100 toward the target (or toward 25 min when open). */
  pct: number;
  /** 0 seed, 1 sprout, 2 young tree, 3 full tree. */
  stage: number;
  /** The target was set and reached. */
  reached: boolean;
  /** Seconds past the target (0 when open or not yet reached). */
  overSec: number;
  /** Over by at least half the target again: a small extra sprout. */
  bonus: boolean;
}

/** Stage from percent of the target. Complete (3) only at the target itself. */
export function stageForPct(pct: number): number {
  if (pct < 25) return 0;
  if (pct < 60) return 1;
  if (pct < 100) return 2;
  return 3;
}

export function focusGrowth(elapsedSec: number, targetMin: number | null): FocusGrowth {
  const sec = Math.max(0, Math.floor(elapsedSec));
  const refSec = (targetMin && targetMin > 0 ? targetMin : DEFAULT_TARGET_MIN) * 60;
  const pct = Math.min(100, (sec / refSec) * 100);
  const reached = targetMin != null && targetMin > 0 && sec >= refSec;
  const overSec = reached ? sec - refSec : 0;
  return { pct, stage: stageForPct(pct), reached, overSec, bonus: reached && overSec >= refSec / 2 };
}

/** "+12m" / "+1h 5m" past the target. */
export function formatOvertime(overSec: number, zh = false): string {
  const totalMin = Math.floor(Math.max(0, overSec) / 60);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (zh) return h > 0 ? `+${h}小时${m > 0 ? `${m}分` : ''}` : `+${m}分`;
  return h > 0 ? `+${h}h${m > 0 ? ` ${m}m` : ''}` : `+${m}m`;
}

/** "~25m" / "~1h" / "约25分钟". */
export function formatTarget(targetMin: number, zh = false): string {
  if (zh) return targetMin >= 60 && targetMin % 60 === 0 ? `约${targetMin / 60}小时` : `约${targetMin}分钟`;
  if (targetMin >= 60) {
    const h = Math.floor(targetMin / 60);
    const m = targetMin % 60;
    return m > 0 ? `~${h}h ${m}m` : `~${h}h`;
  }
  return `~${targetMin}m`;
}

/** A chip's label: "15m", "1h", "45分". */
export function chipLabel(targetMin: number, zh = false): string {
  if (targetMin >= 60 && targetMin % 60 === 0) return zh ? `${targetMin / 60}小时` : `${targetMin / 60}h`;
  return zh ? `${targetMin}分` : `${targetMin}m`;
}

/**
 * Whether "Task is done" starts ticked on the finish screen.
 *
 * - A target the person chose ("about 45m"): ticked once the session reached it.
 * - No chosen target (or "open"): ticked once the session is at least the
 *   task's planned length. The silent 25-minute default never ticks it, so a
 *   long unplanned task is not marked done after one Pomodoro.
 *
 * The owner has not confirmed this default yet: flip it here, nowhere else.
 */
export function defaultTaskDone(input: {
  elapsedSec: number;
  /** minutes the person chose; `null` = chose "open"; `undefined` = never chose */
  chosenTargetMin: number | null | undefined;
  /** the task's planned length in minutes (`plannedMinutes`), or null */
  plannedMin: number | null;
}): boolean {
  const sec = Math.max(0, Math.floor(input.elapsedSec));
  if (typeof input.chosenTargetMin === 'number' && input.chosenTargetMin > 0) return sec >= input.chosenTargetMin * 60;
  if (input.plannedMin != null && input.plannedMin > 0) return sec >= input.plannedMin * 60;
  return false;
}

/**
 * The one honest, kind line on "What did you do?". Null for an open timer.
 * Early:  "18 of ~25 min — a sapling is still a plant."
 * At:     "~25 min, fully grown."
 * Over:   "~25 min, fully grown · +12m"
 */
export function finishLine(elapsedSec: number, targetMin: number | null, zh = false): string | null {
  if (targetMin == null || targetMin <= 0) return null;
  const g = focusGrowth(elapsedSec, targetMin);
  const min = Math.floor(Math.max(0, elapsedSec) / 60);
  if (!g.reached) {
    if (min < 1) return zh ? `约 ${targetMin} 分钟里的头几十秒——也算数。` : `Under a minute of ~${targetMin} — it still counts.`;
    if (g.stage === 0) return zh ? `约 ${targetMin} 分钟里专注了 ${min} 分钟——种子已经发芽了。` : `${min} of ~${targetMin} min — the seed is in the ground.`;
    return zh ? `约 ${targetMin} 分钟里专注了 ${min} 分钟——小树苗也是植物。` : `${min} of ~${targetMin} min — a sapling is still a plant.`;
  }
  const base = zh ? `约 ${targetMin} 分钟，长成了` : `~${targetMin} min, fully grown`;
  return g.overSec >= 60 ? `${base} · ${formatOvertime(g.overSec, zh)}` : `${base}${zh ? '。' : '.'}`;
}

/**
 * The day's grove: one small tree per finished focus stretch. Overlapping
 * spans (a task timer and its saved session moment) merge into one stretch;
 * stretches under a minute are left out. Each tree's stage is its length
 * against the 25-minute rhythm, so a long stretch is a full tree and a short
 * one a sprout — never a dead one.
 */
export function groveStages(spans: ReadonlyArray<{ start: number; end: number }>): number[] {
  const sorted = spans.filter(s => s.end > s.start).sort((a, b) => a.start - b.start);
  const merged: { start: number; end: number }[] = [];
  for (const s of sorted) {
    const last = merged[merged.length - 1];
    if (last && s.start < last.end) last.end = Math.max(last.end, s.end);
    else merged.push({ ...s });
  }
  return merged
    .filter(s => s.end - s.start >= 60_000)
    .map(s => focusGrowth((s.end - s.start) / 1000, DEFAULT_TARGET_MIN).stage);
}

/** How the target is shown in the running sheet (`?forest=a|b|c`). */
export type ForestVariant = 'a' | 'b' | 'c';
export const DEFAULT_FOREST_VARIANT: ForestVariant = 'a';

let forestCached: ForestVariant | null = null;

/**
 * a (default): the ring fills toward the target, "~25m" beside the clock.
 * b: no ring; the tree grows inside a faint outline of the full tree.
 * c: ring and tree as in a, plus a written "18 of ~25 min" under the clock.
 */
export function getForestVariant(): ForestVariant {
  if (forestCached) return forestCached;
  let raw: string | null = null;
  try {
    raw = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('forest');
  } catch {
    raw = null;
  }
  forestCached = raw === 'a' || raw === 'b' || raw === 'c' ? raw : DEFAULT_FOREST_VARIANT;
  return forestCached;
}

/** Tests only. */
export function resetForestVariantForTests(): void {
  forestCached = null;
}
