import { addDays, format, parseISO } from 'date-fns';
import type { AddTodoOptions } from '@/hooks/useTodos';

/**
 * Pure helpers for the in-app assistant (VoiceInputSheet): turn what the
 * `smart-input` edge function returns into the args the existing hooks take,
 * and a canned offline parser for demo mode (no network).
 *
 * The done-block validation is a port of `planLogDone` in
 * supabase/functions/eol-mcp/logic.ts so the app and the MCP connector agree.
 */

export interface SmartInputResult {
  type: 'recap' | 'plan' | 'due';
  title: string;
  original_text?: string;
  tags: string[];
  emoji?: string;
  time_segment?: string;
  /** "HH:mm", the model's local wall-clock time */
  start_time?: string;
  end_time?: string;
  duration_minutes?: number;
  /** "YYYY-MM-DDTHH:mm" */
  due_date?: string;
  is_habit?: boolean;
}

export const MIN_DONE_MINUTES = 5;
export const MAX_DONE_MINUTES = 480;
export const DEFAULT_PLAN_MINUTES = 30;
export const MAX_LOG_DONE_DAYS_BACK = 30;
export const CLOCK_SKEW_MS = 60_000;

type TimeSegment = 'morning' | 'afternoon' | 'evening' | 'anytime';

export type LogDoneResult =
  | { ok: true; startMs: number; endMs: number; durationSec: number }
  | { ok: false; error: string };

/** Port of eol-mcp `planLogDone` (duration limit is the clamp above). */
export function planLogDone(i: {
  startedAtMs: number;
  endedAtMs?: number | null;
  durationMinutes?: number | null;
  nowMs: number;
}): LogDoneResult {
  const { startedAtMs: startMs, nowMs } = i;
  if (startMs > nowMs) return { ok: false, error: 'start_in_future' };
  if (startMs < nowMs - MAX_LOG_DONE_DAYS_BACK * 86_400_000) return { ok: false, error: 'too_far_back' };
  const hasEnd = i.endedAtMs != null;
  const hasDur = i.durationMinutes != null;
  if (!hasEnd && !hasDur) return { ok: false, error: 'need_end_or_duration' };
  let endMs: number;
  let durationSec: number;
  if (hasDur) {
    durationSec = Math.round(i.durationMinutes! * 60);
    endMs = startMs + durationSec * 1000;
    if (hasEnd) {
      if (Math.abs(i.endedAtMs! - endMs) > 60_000) return { ok: false, error: 'inconsistent_end_and_duration' };
      endMs = i.endedAtMs!;
    }
  } else {
    endMs = i.endedAtMs!;
    durationSec = Math.floor((endMs - startMs) / 1000);
  }
  if (endMs <= startMs || durationSec <= 0) return { ok: false, error: 'end_before_start' };
  if (endMs > nowMs + CLOCK_SKEW_MS) return { ok: false, error: 'end_in_future' };
  return { ok: true, startMs, endMs: Math.min(endMs, nowMs), durationSec };
}

const HHMM = /^([01]?\d|2[0-3]):([0-5]\d)$/;

/** Local wall-clock "HH:mm" on a "yyyy-MM-dd" day -> ms since epoch, or null when malformed. */
export function localTimeToMs(dateKey: string, hhmm: string | undefined): number | null {
  if (!hhmm) return null;
  const t = HHMM.exec(hhmm.trim());
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!t || !d) return null;
  const ms = new Date(Number(d[1]), Number(d[2]) - 1, Number(d[3]), Number(t[1]), Number(t[2])).getTime();
  return Number.isFinite(ms) ? ms : null;
}

export function localTimeToISO(dateKey: string, hhmm: string | undefined): string | null {
  const ms = localTimeToMs(dateKey, hhmm);
  return ms == null ? null : new Date(ms).toISOString();
}

export function clampDoneMinutes(minutes: number): number {
  return Math.min(MAX_DONE_MINUTES, Math.max(MIN_DONE_MINUTES, Math.round(minutes)));
}

export function segmentForHour(hour: number): TimeSegment {
  if (hour < 12) return 'morning';
  if (hour < 18) return 'afternoon';
  return 'evening';
}

function asSegment(s: string | undefined): TimeSegment {
  return s === 'morning' || s === 'afternoon' || s === 'evening' ? s : 'anytime';
}

export type AssistantAction =
  | { kind: 'moment'; text: string; emoji?: string; tags: string[] }
  | { kind: 'todo'; title: string; segment: TimeSegment; options?: AddTodoOptions }
  | { kind: 'due'; title: string; dueDate?: string; isHabit?: boolean }
  | { kind: 'rejected'; reason: string };

export interface MapContext {
  /** Final text to store (title, optionally with the ---DETAIL--- block). */
  text: string;
  /** yyyy-MM-dd the sheet is showing; todos are created on this day. */
  selectedDate: string;
  nowMs: number;
}

function resultMinutes(r: SmartInputResult, dateKey: string): number | null {
  if (typeof r.duration_minutes === 'number' && r.duration_minutes > 0) return r.duration_minutes;
  const s = localTimeToMs(dateKey, r.start_time);
  const e = localTimeToMs(dateKey, r.end_time);
  if (s != null && e != null) return e > s ? (e - s) / 60_000 : 0;
  return null;
}

/**
 * Map one confirmed assistant item to the write it should cause.
 * - recap with a duration (or start+end): a completed timeline block on today
 *   (same patch shape as eol-mcp log_done: timer_*, is_completed, progress 100)
 * - recap without: a Recap moment, as before
 * - plan with a start time: a scheduled block (plan_started_at/plan_ended_at)
 * - plan without: a plain Plan todo in its time segment
 * - due: unchanged (title + due date)
 */
export function mapAssistantItem(r: SmartInputResult, ctx: MapContext): AssistantAction {
  const { text, selectedDate, nowMs } = ctx;

  if (r.type === 'due') {
    return { kind: 'due', title: text, dueDate: r.due_date || undefined, isHabit: r.is_habit };
  }

  if (r.type === 'recap') {
    const rawMinutes = resultMinutes(r, selectedDate);
    if (rawMinutes == null) return { kind: 'moment', text, emoji: r.emoji || undefined, tags: r.tags };
    if (rawMinutes <= 0) return { kind: 'rejected', reason: 'end_before_start' };
    const minutes = clampDoneMinutes(rawMinutes);
    const isToday = selectedDate === format(new Date(nowMs), 'yyyy-MM-dd');
    let startMs = localTimeToMs(selectedDate, r.start_time);
    if (startMs == null) {
      // "I just did X for 2 hours": anchored on now, so only meaningful today.
      if (!isToday) return { kind: 'moment', text, emoji: r.emoji || undefined, tags: r.tags };
      startMs = nowMs - minutes * 60_000;
    }
    const plan = planLogDone({ startedAtMs: startMs, durationMinutes: minutes, nowMs });
    if ('error' in plan) return { kind: 'rejected', reason: plan.error };
    return {
      kind: 'todo',
      title: text,
      segment: segmentForHour(new Date(plan.startMs).getHours()),
      options: {
        timer_started_at: new Date(plan.startMs).toISOString(),
        timer_ended_at: new Date(plan.endMs).toISOString(),
        timer_seconds: plan.durationSec,
        is_completed: true,
        progress: 100,
        plan_started_at: null,
        plan_ended_at: null,
      },
    };
  }

  // plan
  const segment = asSegment(r.time_segment);
  const startMs = localTimeToMs(selectedDate, r.start_time);
  if (startMs == null) return { kind: 'todo', title: text, segment };
  let endMs = localTimeToMs(selectedDate, r.end_time);
  if (endMs == null || endMs <= startMs) {
    const mins = typeof r.duration_minutes === 'number' && r.duration_minutes > 0 ? r.duration_minutes : DEFAULT_PLAN_MINUTES;
    endMs = startMs + mins * 60_000;
  }
  return {
    kind: 'todo',
    title: text,
    segment: segment === 'anytime' ? segmentForHour(new Date(startMs).getHours()) : segment,
    options: {
      plan_started_at: new Date(startMs).toISOString(),
      plan_ended_at: new Date(endMs).toISOString(),
    },
  };
}

// ---------------------------------------------------------------- demo stub

const ZH_NUM: Record<string, number> = { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10, 半: 0.5 };

function parseNum(s: string): number {
  if (/^\d+(\.\d+)?$/.test(s)) return Number(s);
  if (s.length === 2 && s[0] === '十') return 10 + (ZH_NUM[s[1]] ?? 0);
  return ZH_NUM[s] ?? NaN;
}

const NUM = '(\\d+(?:\\.\\d+)?|[一二两三四五六七八九十半])';
const ZH_DONE_PREFIX = /^(刚刚|刚才|刚)/;
const EN_DONE_PREFIX = /^(i\s+)?just\s+/i;
const ZH_HOURS = new RegExp(`${NUM}\\s*个?\\s*小时`);
const EN_HOURS = /(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|h)\b/i;
const ZH_MINS = new RegExp(`${NUM}\\s*分钟`);
const EN_MINS = /(\d+)\s*(?:minutes?|mins?)\b/i;
const ZH_CLOCK = /(上午|早上|下午|晚上|中午)?\s*(\d{1,2})\s*[点:：时](?:\s*(\d{1,2})\s*分?)?/;
const EN_CLOCK = /(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i;

function demoDuration(s: string): { minutes: number; match: string } | null {
  let m = ZH_HOURS.exec(s);
  if (m) return { minutes: parseNum(m[1]) * 60, match: m[0] };
  m = EN_HOURS.exec(s);
  if (m) return { minutes: Number(m[1]) * 60, match: m[0] };
  m = ZH_MINS.exec(s);
  if (m) return { minutes: parseNum(m[1]), match: m[0] };
  m = EN_MINS.exec(s);
  if (m) return { minutes: Number(m[1]), match: m[0] };
  return null;
}

function pad(n: number) { return String(n).padStart(2, '0'); }

function demoClock(s: string): { hhmm: string; match: string } | null {
  let m = EN_CLOCK.exec(s);
  if (m) {
    let h = Number(m[1]) % 12;
    if (m[3].toLowerCase() === 'pm') h += 12;
    return { hhmm: `${pad(h)}:${m[2] ?? '00'}`, match: m[0] };
  }
  m = ZH_CLOCK.exec(s);
  if (m) {
    let h = Number(m[2]);
    if ((m[1] === '下午' || m[1] === '晚上') && h < 12) h += 12;
    if (h > 23) return null;
    return { hhmm: `${pad(h)}:${pad(Number(m[3] ?? 0))}`, match: m[0] };
  }
  return null;
}

function tidy(s: string): string {
  return s.replace(/\s+/g, ' ').replace(/^[\s,，。.、的在]+|[\s,，。.、]+$/g, '').trim();
}

/**
 * Canned offline parser for demo mode. Splits on , ， ; ； 。 and recognises:
 * "刚…X小时 / just … X hours" as done, "明天下午3点 / tomorrow 3pm" as a due item
 * with a time, "今天… / today …" with a time as a scheduled plan block, and
 * everything else as a plain todo. Not a language model: a stand-in so the
 * public demo needs no backend.
 */
export function parseDemoInput(input: string, opts: { selectedDate: string }): SmartInputResult[] {
  const parts = input.split(/[，,;；。]/).map(p => p.trim()).filter(Boolean);
  const out: SmartInputResult[] = [];
  for (const raw of parts) {
    const isDone = ZH_DONE_PREFIX.test(raw) || EN_DONE_PREFIX.test(raw);
    const dur = demoDuration(raw);
    if (isDone && dur && dur.minutes > 0) {
      const title = tidy(
        raw.replace(ZH_DONE_PREFIX, '').replace(EN_DONE_PREFIX, '').replace(/\bfor\s+/i, '').replace(dur.match, '').replace('了', ''),
      );
      out.push({ type: 'recap', title: title || raw, original_text: raw, tags: [], duration_minutes: dur.minutes });
      continue;
    }
    const tomorrow = /明天|tomorrow/i.test(raw);
    const today = /今天|today/i.test(raw);
    const clock = tomorrow || today ? demoClock(raw) : null;
    if (clock) {
      const title = tidy(raw.replace(/明天|今天|tomorrow|today/gi, '').replace(clock.match, '').replace(/\bat\b/i, ''));
      const hour = Number(clock.hhmm.slice(0, 2));
      const base: SmartInputResult = {
        type: tomorrow ? 'due' : 'plan',
        title: title || raw,
        original_text: raw,
        tags: [],
        start_time: clock.hhmm,
        time_segment: segmentForHour(hour),
      };
      if (tomorrow) {
        const day = format(addDays(parseISO(opts.selectedDate), 1), 'yyyy-MM-dd');
        base.due_date = `${day}T${clock.hhmm}`;
      }
      out.push(base);
      continue;
    }
    out.push({ type: 'plan', title: raw, original_text: raw, tags: [], time_segment: 'anytime' });
  }
  return out;
}
