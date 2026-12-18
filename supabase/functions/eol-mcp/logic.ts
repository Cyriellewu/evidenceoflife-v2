// Pure helpers for the eol-mcp edge function: validation, timezone day keys
// (Intl, never the runtime's local zone), focus-timer stop maths and the
// deterministic write id. No network, no Deno env, so everything is unit-tested.
//
// The stop maths mirrors src/lib/focusTimer.ts (planStop, buildSessionMomentDraft,
// inheritedPlanRange, timelineDropPatch). fixtures/stop-cases.json holds golden
// vectors generated from those client functions; logic.test.ts asserts them.

import { isDateKey } from "../widget-api/logic.ts";

export const MCP_PREFIX = "eolm_";
export const MCP_TOKEN_MIN = 40;
export const MCP_TOKEN_MAX = 80;
export const AUTO_STOP_HOURS = 8;
export const MAX_LOG_DONE_HOURS = 16;
export const MAX_LOG_DONE_DAYS_BACK = 30;
export const MAX_MOMENT_TEXT = 2000;
export const DEFAULT_PLAN_MINUTES = 30;
export const CLOCK_SKEW_MS = 60_000;

export type Segment = "morning" | "afternoon" | "evening" | "anytime";
export const SEGMENTS: readonly Segment[] = ["morning", "afternoon", "evening", "anytime"];

// ---------------------------------------------------------------- auth

/** Prefix + length + charset check, done before any DB call. */
export function looksLikeMcpToken(raw: unknown): raw is string {
  return typeof raw === "string" && raw.startsWith(MCP_PREFIX) && raw.length >= MCP_TOKEN_MIN &&
    raw.length <= MCP_TOKEN_MAX && /^[A-Za-z0-9_-]+$/.test(raw);
}

/** The raw key from `Authorization: Bearer eolm_...`, or null. */
export function bearerToken(header: string | null | undefined): string | null {
  if (!header) return null;
  const m = /^Bearer ([^\s]+)$/.exec(header.trim());
  return m && looksLikeMcpToken(m[1]) ? m[1] : null;
}

// ---------------------------------------------------------------- ids

/** Port of stableWriteUuid in src/lib/writeSafety.ts. Output must stay byte-identical. */
export async function stableWriteUuid(...parts: string[]): Promise<string> {
  const input = new TextEncoder().encode(parts.join("\u001f"));
  const digest = await crypto.subtle.digest("SHA-256", input);
  const bytes = new Uint8Array(digest).slice(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function isUniqueViolation(error: unknown): boolean {
  return String((error as { code?: unknown } | null)?.code || "") === "23505";
}

export function isUuid(v: unknown): v is string {
  return typeof v === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
}

// ---------------------------------------------------------------- time

const dtfCache = new Map<string, Intl.DateTimeFormat>();
function dtf(tz: string): Intl.DateTimeFormat {
  let f = dtfCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      hourCycle: "h23",
    });
    dtfCache.set(tz, f);
  }
  return f;
}

export function isValidTz(tz: unknown): tz is string {
  if (typeof tz !== "string" || tz.length === 0 || tz.length > 64) return false;
  try {
    dtf(tz);
    return true;
  } catch {
    return false;
  }
}

function parts(ms: number, tz: string): { y: string; m: string; d: string; h: number } {
  const o: Record<string, string> = {};
  for (const p of dtf(tz).formatToParts(new Date(ms))) o[p.type] = p.value;
  return { y: o.year, m: o.month, d: o.day, h: Number(o.hour) % 24 };
}

/** yyyy-MM-dd of an instant in the given IANA zone. */
export function dayKey(ms: number, tz: string): string {
  const p = parts(ms, tz);
  return `${p.y}-${p.m}-${p.d}`;
}

export function localHour(ms: number, tz: string): number {
  return parts(ms, tz).h;
}

export function segmentForHour(h: number): Exclude<Segment, "anytime"> {
  return h < 12 ? "morning" : h < 18 ? "afternoon" : "evening";
}

const ISO_WITH_OFFSET = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2})$/;

/** Epoch ms of an ISO 8601 string that carries an explicit offset; naive strings are rejected. */
export function parseIsoWithOffset(v: unknown): number | null {
  if (typeof v !== "string" || !ISO_WITH_OFFSET.test(v)) return null;
  const ms = Date.parse(v);
  if (!Number.isFinite(ms)) return null;
  // Date.parse rolls 2026-02-30 over to March: require a real calendar day.
  const [y, mo, d] = v.slice(0, 10).split("-").map(Number);
  const cal = new Date(Date.UTC(y, mo - 1, d));
  if (cal.getUTCFullYear() !== y || cal.getUTCMonth() !== mo - 1 || cal.getUTCDate() !== d) return null;
  if (Number(v.slice(11, 13)) > 23) return null;
  return ms;
}

/** "3:05 PM" in the zone, with plain spaces (ICU may emit a narrow no-break space). */
export function fmtTime(ms: number, tz: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit", hour12: true })
    .format(new Date(ms)).replace(/\s/g, " ");
}

/** "20m", "1h 20m", "2 hours" — short and spoken-friendly. */
export function fmtDuration(sec: number): string {
  const total = Math.max(0, Math.round(sec / 60));
  if (total < 1) return "under a minute";
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return h === 1 ? "1 hour" : `${h} hours`;
  return `${h}h ${m}m`;
}

// ---------------------------------------------------------------- stop maths

export interface StopTodo {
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

/** Same as extractLeadingEmoji in src/lib/emoji.ts. */
export function leadingEmoji(title: string): string | undefined {
  const match = title.match(/^(\p{Emoji_Presentation}|\p{Emoji}️)/u);
  return match ? match[0] : undefined;
}

/** inheritedPlanRange from focusTimer.ts, with the same-day test done in `tz`. */
export function inheritedPlanRange(todo: StopTodo, tz: string): { startISO: string; endISO: string } | null {
  if (!todo.plan_started_at || !todo.plan_ended_at) return null;
  if (!todo.timer_started_at) return null;
  if ((todo.timer_seconds || 0) > 0 || todo.timer_ended_at) return null;
  const planStart = new Date(todo.plan_started_at).getTime();
  const planEnd = new Date(todo.plan_ended_at).getTime();
  if (!Number.isFinite(planStart) || !Number.isFinite(planEnd) || planEnd <= planStart) return null;
  const timerStart = new Date(todo.timer_started_at).getTime();
  if (!Number.isFinite(timerStart) || dayKey(planStart, tz) !== dayKey(timerStart, tz)) return null;
  return { startISO: todo.plan_started_at, endISO: todo.plan_ended_at };
}

/** buildSessionMomentDraft from focusTimer.ts (photos omitted: the column defaults to '{}'). */
export function sessionMomentDraft(
  todo: { id: string; title: string; tags?: string[] | null },
  startISO: string,
  endISO: string,
  workingSec: number,
  tz: string,
) {
  const startMs = new Date(startISO).getTime();
  const emoji = leadingEmoji(todo.title);
  return {
    ...(Number.isFinite(startMs) ? { date: dayKey(startMs, tz) } : {}),
    text: todo.title,
    ...(emoji ? { emoji } : {}),
    tags: ["focus-session", `todo-session:${todo.id}`, ...(todo.tags || [])],
    timer_started_at: startISO,
    timer_ended_at: endISO,
    timer_seconds: Math.max(0, Math.floor(workingSec)),
  };
}

export interface StopInput {
  todo: StopTodo;
  nowMs: number;
  complete: boolean;
  /** optional explicit end (epoch ms); defaults to now */
  endedAtMs?: number | null;
  /** optional worked minutes; the server cannot see client pause state */
  minutesWorked?: number | null;
  tz: string;
}

export interface StopPlan {
  todoPatch: {
    timer_started_at: string | null;
    timer_ended_at: string | null;
    timer_seconds: number;
    progress: number;
    is_completed: boolean;
  };
  momentDraft: ReturnType<typeof sessionMomentDraft> | null;
  parentPatch: { id: string; progress: number; is_completed: boolean } | null;
  sessionSec: number;
  endISO: string;
  startISO: string;
  capped: boolean;
  detached: boolean;
}

export type StopResult = { ok: true; plan: StopPlan } | { ok: false; error: string };

/**
 * What stop_timer writes. Mirrors planStop('save_continue') when `complete` is
 * false and planStop('complete') when true. The session is treated as never
 * paused, and capped at AUTO_STOP_HOURS like planAutoStop.
 */
export function planMcpStop(input: StopInput): StopResult {
  const { todo, nowMs, tz } = input;
  const startMs = todo.timer_started_at ? new Date(todo.timer_started_at).getTime() : NaN;
  if (!todo.timer_started_at || todo.timer_ended_at || !Number.isFinite(startMs)) {
    return { ok: false, error: "not_running" };
  }
  let endMs = input.endedAtMs ?? nowMs;
  if (endMs > nowMs + CLOCK_SKEW_MS) return { ok: false, error: "ended_in_future" };
  endMs = Math.min(endMs, nowMs);
  if (endMs <= startMs) return { ok: false, error: "ended_before_start" };

  const capMs = AUTO_STOP_HOURS * 3600_000;
  const wallMs = endMs - startMs;
  let workedSec: number;
  let capped = false;
  if (input.minutesWorked != null) {
    const wantMs = input.minutesWorked * 60_000;
    if (wantMs > wallMs + CLOCK_SKEW_MS) return { ok: false, error: "worked_exceeds_elapsed" };
    workedSec = Math.floor(Math.min(wantMs, capMs) / 1000);
    capped = wantMs > capMs;
  } else if (wallMs > capMs) {
    workedSec = Math.floor(capMs / 1000);
    endMs = startMs + capMs;
    capped = true;
  } else {
    workedSec = Math.floor(wallMs / 1000);
  }
  if (workedSec <= 0) return { ok: false, error: "no_time_worked" };

  const endISO = new Date(endMs).toISOString();
  const range = inheritedPlanRange(todo, tz);
  const viewedDate = dayKey(startMs, tz);
  const endsOnOtherDay = dayKey(endMs, tz) !== viewedDate;
  const banked = (todo.timer_seconds || 0) + workedSec;

  let todoPatch: StopPlan["todoPatch"];
  let detach: boolean;
  let progress: number;
  let completed: boolean;
  if (input.complete) {
    progress = 100;
    completed = true;
    detach = endsOnOtherDay;
    todoPatch = {
      timer_started_at: detach ? null : (range?.startISO ?? todo.timer_started_at),
      timer_ended_at: detach ? null : endISO,
      timer_seconds: banked,
      is_completed: true,
      progress: 100,
    };
  } else {
    progress = todo.progress ?? 0;
    completed = false;
    detach = true;
    todoPatch = {
      timer_started_at: null,
      timer_ended_at: endISO,
      timer_seconds: banked,
      progress,
      is_completed: false,
    };
  }

  const momentDraft = detach
    ? sessionMomentDraft(todo, range?.startISO ?? todo.timer_started_at, endISO, workedSec, tz)
    : null;

  return {
    ok: true,
    plan: {
      todoPatch,
      momentDraft,
      parentPatch: todo.parent_due_id ? { id: todo.parent_due_id, progress, is_completed: completed } : null,
      sessionSec: workedSec,
      endISO,
      startISO: todo.timer_started_at,
      capped,
      detached: detach,
    },
  };
}

/** timelineDropPatch from focusTimer.ts for a slot that has already passed, timer not running. */
export function pastSlotPatch(startISO: string, endISO: string, durationSec: number) {
  return {
    timer_started_at: startISO,
    timer_ended_at: endISO,
    timer_seconds: durationSec,
    is_completed: true,
    progress: 100,
    plan_started_at: null,
    plan_ended_at: null,
  };
}

// ---------------------------------------------------------------- log_done

export interface LogDoneInput {
  startedAtMs: number;
  endedAtMs?: number | null;
  durationMinutes?: number | null;
  nowMs: number;
}

export type LogDoneResult =
  | { ok: true; startMs: number; endMs: number; durationSec: number }
  | { ok: false; error: string };

/** D12: exact duration; end derived from start + duration; inconsistent pairs rejected. */
export function planLogDone(i: LogDoneInput): LogDoneResult {
  const { startedAtMs: startMs, nowMs } = i;
  if (startMs > nowMs) return { ok: false, error: "start_in_future" };
  if (startMs < nowMs - MAX_LOG_DONE_DAYS_BACK * 86_400_000) return { ok: false, error: "too_far_back" };
  const hasEnd = i.endedAtMs != null;
  const hasDur = i.durationMinutes != null;
  if (!hasEnd && !hasDur) return { ok: false, error: "need_end_or_duration" };
  let endMs: number;
  let durationSec: number;
  if (hasDur) {
    durationSec = Math.round(i.durationMinutes! * 60);
    endMs = startMs + durationSec * 1000;
    if (hasEnd) {
      if (Math.abs(i.endedAtMs! - endMs) > 60_000) return { ok: false, error: "inconsistent_end_and_duration" };
      endMs = i.endedAtMs!;
    }
  } else {
    endMs = i.endedAtMs!;
    durationSec = Math.floor((endMs - startMs) / 1000);
  }
  if (endMs <= startMs || durationSec <= 0) return { ok: false, error: "end_before_start" };
  if (endMs > nowMs + CLOCK_SKEW_MS) return { ok: false, error: "end_in_future" };
  if (durationSec > MAX_LOG_DONE_HOURS * 3600) return { ok: false, error: "too_long" };
  return { ok: true, startMs, endMs: Math.min(endMs, nowMs), durationSec };
}

// ---------------------------------------------------------------- input cleaning

export function cleanDate(v: unknown): string | null {
  return isDateKey(v) ? v : null;
}

/** Integer in [min, max] (numeric strings are not accepted), or null. */
export function intInRange(v: unknown, min: number, max: number): number | null {
  return typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : null;
}

/** Finite number in (0, max], or null. */
export function positiveNumber(v: unknown, max: number): number | null {
  return typeof v === "number" && Number.isFinite(v) && v > 0 && v <= max ? v : null;
}
