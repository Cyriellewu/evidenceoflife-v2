// eol-mcp tool handlers. The database is injected (ctx.db) so tests run against
// an in-memory fake. Every query is filtered by the key owner's user_id, uses
// explicit columns (never `photos`, never `*`), and every update/insert ends
// with .select('id') so a 0-row result is reported as not_found.

import { cleanText, cleanTitle } from "../widget-api/logic.ts";
import {
  cleanDate,
  dayKey,
  DEFAULT_PLAN_MINUTES,
  fmtDuration,
  fmtTime,
  intInRange,
  isUniqueViolation,
  isUuid,
  isValidTz,
  localHour,
  MAX_MOMENT_TEXT,
  parseIsoWithOffset,
  pastSlotPatch,
  planLogDone,
  planMcpStop,
  positiveNumber,
  segmentForHour,
  SEGMENTS,
  stableWriteUuid,
  type StopTodo,
} from "./logic.ts";

// deno-lint-ignore no-explicit-any
export type Db = { from(table: string): any };

export interface ToolCtx {
  db: Db;
  owner: string;
  nowMs: number;
  defaultTz: string;
}

export interface ToolResult {
  text: string;
  data: Record<string, unknown>;
  isError?: boolean;
}

export interface ToolDef {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  handler: (ctx: ToolCtx, args: Record<string, unknown>) => Promise<ToolResult>;
}

export const TODO_COLS =
  "id,title,date,time_segment,is_completed,progress,tags,parent_due_id,plan_started_at,plan_ended_at,timer_started_at,timer_ended_at,timer_seconds";
const LIST_COLS =
  "id,title,date,time_segment,is_completed,sort_order,plan_started_at,plan_ended_at,timer_started_at,timer_ended_at,timer_seconds";

const err = (code: string, text: string): ToolResult => ({ text, data: { error: code }, isError: true });
const dbErr = (): ToolResult => err("db_error", "Something went wrong saving that. Try again.");
const notFound = (text = "I couldn't find that task."): ToolResult => err("not_found", text);

function resolveTz(ctx: ToolCtx, v: unknown): string | ToolResult {
  if (v == null) return ctx.defaultTz;
  return isValidTz(v) ? v : err("invalid_tz", "That time zone isn't valid. Use a name like America/New_York.");
}
const isErr = (v: unknown): v is ToolResult => typeof v === "object" && v !== null && "text" in v;

function resolveDate(ctx: ToolCtx, v: unknown, tz: string): string | ToolResult {
  if (v == null) return dayKey(ctx.nowMs, tz);
  return cleanDate(v) ?? err("invalid_date", "The date must look like 2026-12-31.");
}

interface TodoRow extends StopTodo {
  date: string;
  time_segment: string;
  is_completed: boolean;
}

async function getTodo(ctx: ToolCtx, id: string): Promise<TodoRow | ToolResult> {
  const { data, error } = await ctx.db.from("todos").select(TODO_COLS).eq("user_id", ctx.owner).eq("id", id)
    .maybeSingle();
  if (error) return dbErr();
  return data ? (data as TodoRow) : notFound();
}

const isRunning = (t: { timer_started_at: string | null; timer_ended_at: string | null }) =>
  !!t.timer_started_at && !t.timer_ended_at;

// ------------------------------------------------------------------ list_today

interface TodoView {
  id: string;
  title: string;
  done: boolean;
  segment: string;
  plan: { start: string; end: string | null } | null;
  timer: { state: string; started_at: string | null; seconds: number };
}

async function listToday(ctx: ToolCtx, args: Record<string, unknown>): Promise<ToolResult> {
  const tz = resolveTz(ctx, args.tz);
  if (isErr(tz)) return tz;
  const date = resolveDate(ctx, args.date, tz);
  if (isErr(date)) return date;

  const [today, running] = await Promise.all([
    ctx.db.from("todos").select(LIST_COLS).eq("user_id", ctx.owner).eq("date", date)
      .is("parent_due_id", null).is("due_date", null).order("sort_order", { ascending: true }).limit(50),
    ctx.db.from("todos").select(LIST_COLS).eq("user_id", ctx.owner).not("timer_started_at", "is", null)
      .is("timer_ended_at", null).neq("date", date).limit(10),
  ]);
  if (today.error || running.error) return dbErr();

  // deno-lint-ignore no-explicit-any
  const shape = (t: any): TodoView => {
    const state = isRunning(t) ? "running" : t.timer_seconds ? "stopped" : "none";
    return {
      id: t.id as string,
      title: t.title as string,
      done: !!t.is_completed,
      segment: t.time_segment as string,
      plan: t.plan_started_at ? { start: t.plan_started_at as string, end: (t.plan_ended_at ?? null) as string | null } : null,
      timer: { state, started_at: (t.timer_started_at ?? null) as string | null, seconds: (t.timer_seconds ?? 0) as number },
    };
  };
  const todos: TodoView[] = (today.data ?? []).map(shape);
  const otherRunning: TodoView[] = (running.data ?? []).map(shape);
  const runningAll = [...todos.filter((t) => t.timer.state === "running"), ...otherRunning];

  const elapsed = (t: TodoView) =>
    t.timer.seconds + Math.max(0, Math.floor((ctx.nowMs - new Date(t.timer.started_at!).getTime()) / 1000));

  const lines: string[] = [];
  if (runningAll.length) {
    const r = runningAll[0];
    lines.push(`Timer running on ${r.title}, ${fmtDuration(elapsed(r))} so far.`);
  }
  const open = todos.filter((t) => !t.done);
  const doneCount = todos.length - open.length;
  if (todos.length === 0) {
    lines.push("Nothing on the list for that day.");
  } else {
    const top = open.slice(0, 5).map((t) => t.title);
    let s = `${todos.length} ${todos.length === 1 ? "task" : "tasks"}, ${doneCount} done.`;
    if (top.length) {
      s += ` Open: ${top.join(", ")}`;
      if (open.length > 5) s += ` and ${open.length - 5} more`;
      s += ".";
    }
    lines.push(s);
  }
  return { text: lines.join(" "), data: { date, tz, todos, running_elsewhere: otherRunning } };
}

// ------------------------------------------------------------------ add_todos

async function addTodos(ctx: ToolCtx, args: Record<string, unknown>): Promise<ToolResult> {
  const tz = resolveTz(ctx, args.tz);
  if (isErr(tz)) return tz;
  const date = resolveDate(ctx, args.date, tz);
  if (isErr(date)) return date;
  const items = args.items;
  if (!Array.isArray(items) || items.length < 1 || items.length > 20) {
    return err("invalid_items", "Give me between 1 and 20 tasks.");
  }

  type Clean = { title: string; segment: string; planStart: string | null; planEnd: string | null; droppedDuration: boolean };
  const cleaned: Clean[] = [];
  for (const raw of items) {
    const it = (raw ?? {}) as Record<string, unknown>;
    const title = cleanTitle(it.title);
    if (!title) return err("invalid_title", "Each task needs a short title.");
    const segment = it.time_segment == null ? "anytime" : String(it.time_segment);
    if (!(SEGMENTS as readonly string[]).includes(segment)) {
      return err("invalid_time_segment", "time_segment must be morning, afternoon, evening or anytime.");
    }
    let planStart: string | null = null;
    let planEnd: string | null = null;
    let duration: number | null = null;
    if (it.duration_minutes != null) {
      duration = intInRange(it.duration_minutes, 5, 480);
      if (duration == null) return err("invalid_duration", "Duration must be 5 to 480 minutes.");
    }
    if (it.planned_start != null) {
      const ms = parseIsoWithOffset(it.planned_start);
      if (ms == null) {
        return err("invalid_planned_start", "planned_start needs a time zone offset, like 2026-12-12T15:00:00-05:00.");
      }
      planStart = new Date(ms).toISOString();
      planEnd = new Date(ms + (duration ?? DEFAULT_PLAN_MINUTES) * 60_000).toISOString();
    }
    cleaned.push({ title, segment, planStart, planEnd, droppedDuration: duration != null && planStart == null });
  }

  const created: { id: string; title: string }[] = [];
  const existing: { id: string; title: string }[] = [];
  const seen = new Set<string>();
  for (const c of cleaned) {
    const key = `${c.title}\u0000${c.planStart ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const id = await stableWriteUuid(ctx.owner, "add_todos", date, c.title, c.planStart ?? "");
    const row: Record<string, unknown> = {
      id,
      user_id: ctx.owner,
      title: c.title,
      date,
      time_segment: c.segment,
    };
    if (c.planStart) {
      row.plan_started_at = c.planStart;
      row.plan_ended_at = c.planEnd;
    }
    const { error } = await ctx.db.from("todos").insert(row).select("id");
    if (error && isUniqueViolation(error)) existing.push({ id, title: c.title });
    else if (error) return { ...dbErr(), data: { error: "db_error", created, existing } };
    else created.push({ id, title: c.title });
  }

  const dropped = cleaned.some((c) => c.droppedDuration);
  let text = created.length === 1 ? `Added ${created[0].title}.` : `Added ${created.length} tasks.`;
  if (created.length === 0) text = existing.length === 1 ? `${existing[0].title} is already there.` : "Those are already there.";
  else if (existing.length) text += ` ${existing.length} already there.`;
  if (dropped) text += " I didn't keep the duration because there's no start time.";
  return { text, data: { date, tz, created, already_existed: existing, duration_dropped: dropped } };
}

// ------------------------------------------------------------------ start_timer

async function startTimer(ctx: ToolCtx, args: Record<string, unknown>): Promise<ToolResult> {
  if (!isUuid(args.todo_id)) return err("invalid_todo_id", "I need a task id from list_today.");
  const todo = await getTodo(ctx, args.todo_id);
  if (isErr(todo)) return todo;
  if (todo.is_completed) return err("already_completed", `${todo.title} is already done.`);

  const { data: others, error: oErr } = await ctx.db.from("todos").select("id,title").eq("user_id", ctx.owner)
    .not("timer_started_at", "is", null).is("timer_ended_at", null).neq("id", todo.id).limit(5);
  if (oErr) return dbErr();
  const otherRunning = (others ?? []) as { id: string; title: string }[];
  const alsoText = otherRunning.length ? ` ${otherRunning[0].title} is still running.` : "";

  if (isRunning(todo)) {
    return {
      text: `Already timing ${todo.title}.${alsoText}`,
      data: { todo_id: todo.id, already_running: true, started_at: todo.timer_started_at, other_running: otherRunning.map((o) => o.id) },
    };
  }

  const startedAt = new Date(ctx.nowMs).toISOString();
  let q = ctx.db.from("todos").update({ timer_started_at: startedAt, timer_ended_at: null, updated_at: startedAt })
    .eq("user_id", ctx.owner).eq("id", todo.id).eq("is_completed", false);
  q = todo.timer_started_at == null ? q.is("timer_started_at", null) : q.eq("timer_started_at", todo.timer_started_at);
  const { data, error } = await q.select("id");
  if (error) return dbErr();
  if (!data || data.length === 0) return notFound("That task changed while I was starting it. Try again.");
  return {
    text: `Started ${todo.title}.${alsoText}`,
    data: { todo_id: todo.id, started_at: startedAt, other_running: otherRunning.map((o) => o.id) },
  };
}

// ------------------------------------------------------------------ stop (shared)

async function stopCore(
  ctx: ToolCtx,
  todo: TodoRow,
  o: { complete: boolean; endedAtMs?: number | null; minutesWorked?: number | null; tz: string },
): Promise<ToolResult> {
  const res = planMcpStop({ todo, nowMs: ctx.nowMs, complete: o.complete, endedAtMs: o.endedAtMs, minutesWorked: o.minutesWorked, tz: o.tz });
  if (!res.ok) {
    const msg: Record<string, string> = {
      not_running: `${todo.title} isn't being timed.`,
      ended_in_future: "That end time is in the future.",
      ended_before_start: "That end time is before the timer started.",
      worked_exceeds_elapsed: "That's more time than has passed since the timer started.",
      no_time_worked: "No time has passed on that timer yet.",
    };
    return err(res.error, msg[res.error] ?? "I couldn't stop that timer.");
  }
  const { plan } = res;
  const stamp = new Date(ctx.nowMs).toISOString();

  // 1. Session moment first, under its deterministic id (23505 = already saved).
  //    If the guarded update below then matches 0 rows, another writer stopped
  //    this same session with the identical id, so the moment is kept.
  let momentSaved: boolean | null = null;
  if (plan.momentDraft) {
    const momentId = await stableWriteUuid("focus-session", todo.id, new Date(plan.momentDraft.timer_started_at).toISOString());
    const { error: mErr } = await ctx.db.from("moments").insert({ id: momentId, user_id: ctx.owner, ...plan.momentDraft })
      .select("id");
    if (mErr && !isUniqueViolation(mErr)) {
      return { ...err("db_error", "I couldn't save that session. Nothing was changed, so try again."), data: { error: "db_error", moment_saved: false } };
    }
    momentSaved = true;
  }

  // 2. Guarded by the snapshot: a stale or duplicate stop matches 0 rows.
  const { data, error } = await ctx.db.from("todos").update({ ...plan.todoPatch, updated_at: stamp })
    .eq("user_id", ctx.owner).eq("id", todo.id).eq("timer_started_at", todo.timer_started_at!).is("timer_ended_at", null)
    .select("id");
  if (error) return { ...dbErr(), data: { error: "db_error", moment_saved: momentSaved } };
  if (!data || data.length === 0) {
    return { ...notFound(`${todo.title} was already stopped.`), data: { error: "not_found", already_stopped: true, moment_saved: momentSaved } };
  }

  if (plan.parentPatch) {
    const { id, ...patch } = plan.parentPatch;
    await ctx.db.from("todos").update({ ...patch, updated_at: stamp }).eq("user_id", ctx.owner).eq("id", id).select("id");
  }

  const dur = fmtDuration(plan.sessionSec);
  let text = o.complete ? `Done. ${todo.title}, ${dur}.` : `Stopped ${todo.title} at ${dur}.`;
  if (plan.capped) text += " I capped it at 8 hours.";
  return {
    text,
    data: {
      todo_id: todo.id,
      completed: o.complete,
      session_seconds: plan.sessionSec,
      total_seconds: plan.todoPatch.timer_seconds,
      started_at: plan.startISO,
      ended_at: plan.endISO,
      capped: plan.capped,
      moment_saved: momentSaved,
    },
  };
}

async function stopTimer(ctx: ToolCtx, args: Record<string, unknown>): Promise<ToolResult> {
  if (!isUuid(args.todo_id)) return err("invalid_todo_id", "I need a task id from list_today.");
  const tz = resolveTz(ctx, args.tz);
  if (isErr(tz)) return tz;
  if (args.complete != null && typeof args.complete !== "boolean") return err("invalid_complete", "complete must be true or false.");
  let endedAtMs: number | null = null;
  if (args.ended_at != null) {
    endedAtMs = parseIsoWithOffset(args.ended_at);
    if (endedAtMs == null) return err("invalid_ended_at", "ended_at needs a time zone offset, like 2026-12-12T15:00:00-05:00.");
  }
  let minutesWorked: number | null = null;
  if (args.minutes_worked != null) {
    minutesWorked = positiveNumber(args.minutes_worked, 480);
    if (minutesWorked == null) return err("invalid_minutes_worked", "minutes_worked must be between 0 and 480.");
  }
  const todo = await getTodo(ctx, args.todo_id);
  if (isErr(todo)) return todo;
  return stopCore(ctx, todo, { complete: args.complete === true, endedAtMs, minutesWorked, tz });
}

// ------------------------------------------------------------------ log_done

async function logDone(ctx: ToolCtx, args: Record<string, unknown>): Promise<ToolResult> {
  const tz = resolveTz(ctx, args.tz);
  if (isErr(tz)) return tz;
  const title = cleanTitle(args.title);
  if (!title) return err("invalid_title", "I need a short title for what you did.");
  const startedAtMs = parseIsoWithOffset(args.started_at);
  if (startedAtMs == null) return err("invalid_started_at", "started_at needs a time zone offset, like 2026-12-12T09:00:00-05:00.");
  let endedAtMs: number | null = null;
  if (args.ended_at != null) {
    endedAtMs = parseIsoWithOffset(args.ended_at);
    if (endedAtMs == null) return err("invalid_ended_at", "ended_at needs a time zone offset.");
  }
  let durationMinutes: number | null = null;
  if (args.duration_minutes != null) {
    durationMinutes = positiveNumber(args.duration_minutes, 960);
    if (durationMinutes == null) return err("invalid_duration", "Duration must be between 1 minute and 16 hours.");
  }
  if (args.todo_id != null && !isUuid(args.todo_id)) return err("invalid_todo_id", "That task id isn't valid.");

  const plan = planLogDone({ startedAtMs, endedAtMs, durationMinutes, nowMs: ctx.nowMs });
  if (!plan.ok) {
    const msg: Record<string, string> = {
      start_in_future: "That start time is in the future.",
      too_far_back: "I can only log the last 30 days.",
      need_end_or_duration: "Give me an end time or a duration.",
      inconsistent_end_and_duration: "The end time and duration don't match.",
      end_before_start: "The end has to be after the start.",
      end_in_future: "That end time is in the future.",
      too_long: "That's longer than 16 hours.",
    };
    return err(plan.error, msg[plan.error] ?? "I couldn't log that.");
  }
  const startISO = new Date(plan.startMs).toISOString();
  const endISO = new Date(plan.endMs).toISOString();
  const stamp = new Date(ctx.nowMs).toISOString();
  const dur = fmtDuration(plan.durationSec);
  const when = `${fmtTime(plan.startMs, tz)} to ${fmtTime(plan.endMs, tz)}`;

  if (typeof args.todo_id === "string") {
    const todo = await getTodo(ctx, args.todo_id);
    if (isErr(todo)) return todo;
    if (isRunning(todo)) return err("timer_running", `${todo.title} has a timer running. Stop it first.`);
    const { data, error } = await ctx.db.from("todos")
      .update({ ...pastSlotPatch(startISO, endISO, plan.durationSec), updated_at: stamp })
      .eq("user_id", ctx.owner).eq("id", todo.id).select("id");
    if (error) return dbErr();
    if (!data || data.length === 0) return notFound();
    return { text: `Logged ${dur} on ${todo.title}, ${when}.`, data: { todo_id: todo.id, started_at: startISO, ended_at: endISO, seconds: plan.durationSec } };
  }

  const date = dayKey(plan.startMs, tz);
  const id = await stableWriteUuid(ctx.owner, "log_done", title, startISO);
  const { error } = await ctx.db.from("todos").insert({
    id,
    user_id: ctx.owner,
    title,
    date,
    time_segment: segmentForHour(localHour(plan.startMs, tz)),
    ...pastSlotPatch(startISO, endISO, plan.durationSec),
  }).select("id");
  if (error && !isUniqueViolation(error)) return dbErr();
  return {
    text: error ? `Already logged ${title}.` : `Logged ${dur} on ${title}, ${when}.`,
    data: { todo_id: id, date, started_at: startISO, ended_at: endISO, seconds: plan.durationSec, already_logged: !!error },
  };
}

// ------------------------------------------------------------------ complete_todo

async function completeTodo(ctx: ToolCtx, args: Record<string, unknown>): Promise<ToolResult> {
  if (!isUuid(args.todo_id)) return err("invalid_todo_id", "I need a task id from list_today.");
  if (args.done != null && typeof args.done !== "boolean") return err("invalid_done", "done must be true or false.");
  const tz = resolveTz(ctx, args.tz);
  if (isErr(tz)) return tz;
  const done = args.done !== false;
  const todo = await getTodo(ctx, args.todo_id);
  if (isErr(todo)) return todo;

  if (done && isRunning(todo)) return stopCore(ctx, todo, { complete: true, tz });

  const { data, error } = await ctx.db.from("todos")
    .update({ is_completed: done, progress: done ? 100 : 0, updated_at: new Date(ctx.nowMs).toISOString() })
    .eq("user_id", ctx.owner).eq("id", todo.id).select("id");
  if (error) return dbErr();
  if (!data || data.length === 0) return notFound();
  return {
    text: done ? `Checked off ${todo.title}.` : `Reopened ${todo.title}.`,
    data: { todo_id: todo.id, done },
  };
}

// ------------------------------------------------------------------ log_moment

const MOMENT_FORBIDDEN = ["duration_minutes", "duration", "minutes", "minutes_worked", "ended_at", "started_at", "timer_seconds"];

async function logMoment(ctx: ToolCtx, args: Record<string, unknown>): Promise<ToolResult> {
  for (const k of MOMENT_FORBIDDEN) {
    if (args[k] != null) return err("duration_not_allowed", "A moment is a note, not time worked. Use log_done for time spent.");
  }
  const tz = resolveTz(ctx, args.tz);
  if (isErr(tz)) return tz;
  if (typeof args.text !== "string" || args.text.trim().length === 0) return err("invalid_text", "What should the note say?");
  if (args.text.trim().length > MAX_MOMENT_TEXT) return err("text_too_long", "That note is too long. Keep it under 2000 characters.");
  const text = cleanText(args.text)!;

  let atISO: string | null = null;
  let atMs: number | null = null;
  if (args.at != null) {
    atMs = parseIsoWithOffset(args.at);
    if (atMs == null) return err("invalid_at", "at needs a time zone offset, like 2026-12-12T15:00:00-05:00.");
    if (atMs > ctx.nowMs + 86_400_000) return err("invalid_at", "That time is too far in the future.");
    atISO = new Date(atMs).toISOString();
  }
  let date: string;
  if (args.date != null) {
    const d = cleanDate(args.date);
    if (!d) return err("invalid_date", "The date must look like 2026-12-31.");
    if (atMs != null && dayKey(atMs, tz) !== d) return err("date_at_mismatch", "The date doesn't match the time.");
    date = d;
  } else {
    date = dayKey(atMs ?? ctx.nowMs, tz);
  }

  const id = await stableWriteUuid(ctx.owner, "log_moment", text, atISO ?? date);
  const { error } = await ctx.db.from("moments").insert({
    id,
    user_id: ctx.owner,
    date,
    text,
    tags: [],
    timer_started_at: atISO,
    timer_ended_at: null,
    timer_seconds: null,
  }).select("id");
  if (error && !isUniqueViolation(error)) return dbErr();
  return {
    text: error ? "That note is already saved." : atMs != null ? `Saved a note at ${fmtTime(atMs, tz)}.` : "Saved a note.",
    data: { moment_id: id, date, at: atISO, already_saved: !!error },
  };
}

// ------------------------------------------------------------------ definitions

const tzProp = { type: "string", description: "IANA time zone, e.g. America/New_York. Defaults to the owner's usual zone." };
const todoIdProp = { type: "string", description: "Task id (UUID) from list_today." };

export const TOOLS: ToolDef[] = [
  {
    name: "list_today",
    description:
      "List the person's tasks for a day in Evidence of Life, with their plan slots and timers. Call this first whenever you need task ids " +
      "for start_timer, stop_timer, complete_todo or log_done. Also reports any timer still running from another day. Defaults to today.",
    inputSchema: {
      type: "object",
      properties: {
        date: { type: "string", description: "Day as YYYY-MM-DD. Defaults to today in tz." },
        tz: tzProp,
      },
      additionalProperties: false,
    },
    handler: listToday,
  },
  {
    name: "add_todos",
    description:
      "Add 1 to 20 tasks to a day. For each task give time_segment (morning, afternoon, evening or anytime) and, when you know the slot, " +
      "planned_start (ISO 8601 WITH a UTC offset, e.g. 2026-12-12T15:00:00-05:00) and duration_minutes (5 to 480). Always pass planned_start " +
      "when the slot is known: duration_minutes is only kept together with planned_start (a planned_start without a duration defaults to 30 minutes). " +
      "Repeating the same call does not create duplicates. Do not use this for work already done; use log_done.",
    inputSchema: {
      type: "object",
      properties: {
        date: { type: "string", description: "Day as YYYY-MM-DD. Defaults to today in tz." },
        tz: tzProp,
        items: {
          type: "array",
          minItems: 1,
          maxItems: 20,
          items: {
            type: "object",
            properties: {
              title: { type: "string", maxLength: 200 },
              time_segment: { type: "string", enum: ["morning", "afternoon", "evening", "anytime"], default: "anytime" },
              planned_start: { type: "string", description: "ISO 8601 with UTC offset, e.g. 2026-12-12T15:00:00-05:00" },
              duration_minutes: { type: "integer", minimum: 5, maximum: 480 },
            },
            required: ["title"],
            additionalProperties: false,
          },
        },
      },
      required: ["items"],
      additionalProperties: false,
    },
    handler: addTodos,
  },
  {
    name: "start_timer",
    description:
      "Start the focus timer on a task now. Needs the task id from list_today. Does nothing if that task is already being timed, refuses " +
      "completed tasks, and tells you about other timers still running (it never stops them; use stop_timer for that).",
    inputSchema: { type: "object", properties: { todo_id: todoIdProp }, required: ["todo_id"], additionalProperties: false },
    handler: startTimer,
  },
  {
    name: "stop_timer",
    description:
      "Stop a running timer. By default it saves the session and leaves the task open; set complete=true to also mark the task done. " +
      "Time is counted as wall-clock since the timer started (breaks cannot be seen), capped at 8 hours; pass minutes_worked when the person " +
      "took breaks, or ended_at (ISO 8601 with UTC offset) when they actually stopped earlier.",
    inputSchema: {
      type: "object",
      properties: {
        todo_id: todoIdProp,
        complete: { type: "boolean", default: false, description: "Also mark the task done." },
        ended_at: { type: "string", description: "When work really ended, ISO 8601 with UTC offset. Defaults to now." },
        minutes_worked: { type: "number", exclusiveMinimum: 0, maximum: 480, description: "Actual focused minutes, if less than elapsed time." },
        tz: tzProp,
      },
      required: ["todo_id"],
      additionalProperties: false,
    },
    handler: stopTimer,
  },
  {
    name: "log_done",
    description:
      "Record time already spent on something: use this for 'I did X for N hours' or 'I worked on X from 9 to 11'. Give started_at " +
      "(ISO 8601 WITH a UTC offset) plus either duration_minutes or ended_at; if you pass both they must agree. Creates a finished task on " +
      "the timeline (or logs onto an existing one if you pass todo_id, which clears its plan slot). Not for notes (use log_moment) and not for " +
      "a timer that is running (use stop_timer). Max 16 hours, at most 30 days back, not in the future.",
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string", maxLength: 200 },
        started_at: { type: "string", description: "ISO 8601 with UTC offset, e.g. 2026-12-12T09:00:00-05:00" },
        ended_at: { type: "string", description: "ISO 8601 with UTC offset." },
        duration_minutes: { type: "number", exclusiveMinimum: 0, maximum: 960 },
        todo_id: { type: "string", description: "Optional existing task (UUID) to log the time onto instead of creating one." },
        tz: tzProp,
      },
      required: ["title", "started_at"],
      additionalProperties: false,
    },
    handler: logDone,
  },
  {
    name: "complete_todo",
    description:
      "Mark a task done (or reopen it with done=false). If the task has a timer running, the timer is stopped and its session saved first. " +
      "Needs the task id from list_today.",
    inputSchema: {
      type: "object",
      properties: { todo_id: todoIdProp, done: { type: "boolean", default: true }, tz: tzProp },
      required: ["todo_id"],
      additionalProperties: false,
    },
    handler: completeTodo,
  },
  {
    name: "log_moment",
    description:
      "Save a short note pinned to a time or day in the person's timeline (a thought, an event, how something went). It is only a note: " +
      "it does NOT record time worked, and it rejects any duration. For 'I did X for N hours' use log_done instead. Up to 2000 characters.",
    inputSchema: {
      type: "object",
      properties: {
        text: { type: "string", maxLength: 2000 },
        at: { type: "string", description: "Optional time to pin the note to, ISO 8601 with UTC offset." },
        date: { type: "string", description: "Optional day as YYYY-MM-DD when there is no specific time. Defaults to today in tz." },
        tz: tzProp,
      },
      required: ["text"],
      additionalProperties: false,
    },
    handler: logMoment,
  },
];
