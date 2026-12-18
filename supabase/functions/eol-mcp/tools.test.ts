// Run: deno test --no-check supabase/functions/eol-mcp/tools.test.ts
import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { _resetRateLimit, type Deps, handle, makeLookupToken } from "./index.ts";
import { stableWriteUuid } from "./logic.ts";
import { hashToken } from "../widget-api/logic.ts";

// ---------------------------------------------------------------- fake db
type Row = Record<string, unknown>;
interface Call { table: string; op: string; filters: [string, string, unknown][]; payload?: unknown; cols?: string }

class FakeDb {
  tables: Record<string, Row[]> = { todos: [], moments: [], widget_tokens: [] };
  calls: Call[] = [];
  failTables = new Set<string>();
  /** columns that "do not exist": any select naming one errors, like Postgres */
  missingCols = new Set<string>();
  from(table: string) {
    return new Query(this, table);
  }
}

class Query {
  op = "select";
  payload: Row = {};
  filters: [string, string, unknown][] = [];
  cols = "";
  returning = false;
  lim = Infinity;
  ord: [string, boolean] | null = null;
  constructor(private db: FakeDb, private table: string) {}
  select(cols: string) {
    this.cols = cols;
    this.returning = true;
    return this;
  }
  insert(row: Row) {
    this.op = "insert";
    this.payload = row;
    return this;
  }
  update(row: Row) {
    this.op = "update";
    this.payload = row;
    return this;
  }
  eq(c: string, v: unknown) { this.filters.push([c, "eq", v]); return this; }
  neq(c: string, v: unknown) { this.filters.push([c, "neq", v]); return this; }
  is(c: string, v: unknown) { this.filters.push([c, "is", v]); return this; }
  not(c: string, _o: string, v: unknown) { this.filters.push([c, "not", v]); return this; }
  order(c: string, o?: { ascending?: boolean }) { this.ord = [c, o?.ascending !== false]; return this; }
  limit(n: number) { this.lim = n; return this; }
  maybeSingle() { this.lim = 1; return this.run().then((r) => ({ data: r.data?.[0] ?? null, error: r.error })); }
  // deno-lint-ignore no-explicit-any
  then(res: any, rej: any) { return this.run().then(res, rej); }

  private match(r: Row) {
    return this.filters.every(([c, k, v]) => {
      if (k === "eq") return r[c] === v;
      if (k === "neq") return r[c] !== v;
      if (k === "is") return (r[c] ?? null) === v;
      return (r[c] ?? null) !== v; // not(..., 'is', null)
    });
  }

  async run(): Promise<{ data: Row[] | null; error: { code?: string; message: string } | null }> {
    const db = this.db;
    db.calls.push({ table: this.table, op: this.op, filters: this.filters, payload: this.payload, cols: this.cols });
    // Safety invariants every handler must satisfy.
    assert(!/\*|photos/.test(this.cols), `select must not use * or photos: ${this.cols}`);
    if (this.table !== "widget_tokens") {
      if (this.op === "insert") assert(typeof this.payload.user_id === "string", "insert needs user_id");
      else assert(this.filters.some(([c, k]) => c === "user_id" && k === "eq"), `${this.op} on ${this.table} needs .eq('user_id')`);
      if (this.op !== "select") assert(this.returning, `${this.op} must end with .select('id')`);
    }
    if (this.cols.split(",").some((c) => db.missingCols.has(c.trim()))) {
      return { data: null, error: { code: "42703", message: "column does not exist" } };
    }
    if (db.failTables.has(this.table)) return { data: null, error: { message: "boom" } };
    const rows = db.tables[this.table];
    if (this.op === "insert") {
      if (rows.some((r) => r.id === this.payload.id)) return { data: null, error: { code: "23505", message: "dup" } };
      rows.push({ ...this.payload });
      return { data: [{ id: this.payload.id as string }], error: null };
    }
    let hit = rows.filter((r) => this.match(r));
    if (this.ord) hit = [...hit].sort((a, b) => ((a[this.ord![0]] as number) - (b[this.ord![0]] as number)) * (this.ord![1] ? 1 : -1));
    hit = hit.slice(0, this.lim);
    if (this.op === "update") {
      for (const r of hit) Object.assign(r, this.payload);
      return { data: hit.map((r) => ({ id: r.id })), error: null };
    }
    return { data: hit.map((r) => ({ ...r })), error: null };
  }
}

// ---------------------------------------------------------------- harness
const NOW = Date.parse("2026-12-12T20:00:00Z"); // 3:00 PM in New York
const KEY_A = "eolm_" + "A".repeat(43);
const KEY_B = "eolm_" + "B".repeat(43);
const USER_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const USER_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const T1 = "11111111-1111-4111-8111-111111111111";
const T2 = "22222222-2222-4222-8222-222222222222";

function setup() {
  _resetRateLimit();
  const db = new FakeDb();
  const keys: Record<string, string> = { [KEY_A]: USER_A, [KEY_B]: USER_B };
  const deps: Deps = {
    lookupToken: (raw) => Promise.resolve(keys[raw] ?? null),
    db,
    now: () => NOW,
    defaultTz: "America/New_York",
  };
  return { db, deps };
}

function todo(over: Row = {}): Row {
  return {
    id: T1, user_id: USER_A, title: "Write report", date: "2026-12-12", time_segment: "anytime", is_completed: false,
    progress: 0, tags: [], parent_due_id: null, due_date: null, sort_order: 0, plan_started_at: null, plan_ended_at: null,
    timer_started_at: null, timer_ended_at: null, timer_seconds: 0, ...over,
  };
}

// deno-lint-ignore no-explicit-any
async function rpc(deps: Deps, body: unknown, key: string | null = KEY_A, extra: Record<string, string> = {}): Promise<{ status: number; json: any; res: Response }> {
  const headers: Record<string, string> = { "Content-Type": "application/json", ...extra };
  if (key) headers.Authorization = `Bearer ${key}`;
  const res = await handle(new Request("https://x.test/functions/v1/eol-mcp", { method: "POST", headers, body: JSON.stringify(body) }), deps);
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : null, res };
}
const call = (name: string, args: Record<string, unknown> = {}) => ({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } });

// ---------------------------------------------------------------- JSON-RPC / auth
Deno.test("initialize, ping, tools/list (7 tools), notifications", async () => {
  const { deps } = setup();
  const init = await rpc(deps, { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } });
  assertEquals(init.json.result.protocolVersion, "2025-06-18");
  assertEquals(init.json.result.serverInfo.name, "eol-mcp");
  assert(init.json.result.capabilities.tools);
  assertEquals((await rpc(deps, { jsonrpc: "2.0", id: 2, method: "ping" })).json.result, {});
  const list = await rpc(deps, { jsonrpc: "2.0", id: 3, method: "tools/list" });
  assertEquals(
    list.json.result.tools.map((t: { name: string }) => t.name),
    ["list_today", "add_todos", "start_timer", "stop_timer", "log_done", "complete_todo", "log_moment"],
  );
  for (const t of list.json.result.tools) assertEquals(t.inputSchema.type, "object");
  const note = await rpc(deps, { jsonrpc: "2.0", method: "notifications/initialized" });
  assertEquals(note.status, 202);
});

Deno.test("GET is 405, bad JSON -32700, unknown method -32601, unknown tool -32602, 33KB rejected", async () => {
  const { deps } = setup();
  const get = await handle(new Request("https://x.test/", { headers: { Authorization: `Bearer ${KEY_A}` } }), deps);
  assertEquals(get.status, 405);
  const bad = await handle(new Request("https://x.test/", { method: "POST", headers: { Authorization: `Bearer ${KEY_A}` }, body: "{nope" }), deps);
  assertEquals((await bad.json()).error.code, -32700);
  assertEquals((await rpc(deps, { jsonrpc: "2.0", id: 1, method: "nope/x" })).json.error.code, -32601);
  assertEquals((await rpc(deps, call("delete_everything"))).json.error.code, -32602);
  const big = await handle(new Request("https://x.test/", { method: "POST", headers: { Authorization: `Bearer ${KEY_A}` }, body: "x".repeat(33 * 1024) }), deps);
  assertEquals(big.status, 413);
});

Deno.test("auth: only Bearer eolm_; widget keys and junk get identical 401s before any DB call", async () => {
  const { deps, db } = setup();
  const bodies: string[] = [];
  const headersList: (string | null)[] = [
    `Bearer eolw_${"a".repeat(43)}`, // widget key
    `Bearer ${KEY_A}x!`, "Bearer eolm_short", KEY_A, "Basic abc", null, `Bearer ${"eolm_" + "Z".repeat(43)}`, // unknown key
  ];
  for (const h of headersList) {
    const res = await handle(new Request("https://x.test/", { method: "POST", headers: h ? { Authorization: h } : {}, body: "{}" }), deps);
    assertEquals(res.status, 401);
    bodies.push(await res.text());
  }
  assertEquals(new Set(bodies).size, 1);
  // x-widget-token is not a credential here
  const res = await handle(new Request("https://x.test/", { method: "POST", headers: { "x-widget-token": KEY_A }, body: "{}" }), deps);
  assertEquals(res.status, 401);
  assertEquals(db.calls.length, 0);
});

Deno.test("origin allowlist: foreign Origin is 403, claude.ai is allowed without wildcard CORS", async () => {
  const { deps } = setup();
  const evil = await rpc(deps, { jsonrpc: "2.0", id: 1, method: "ping" }, KEY_A, { Origin: "https://evil.example" });
  assertEquals(evil.status, 403);
  const ok = await rpc(deps, { jsonrpc: "2.0", id: 1, method: "ping" }, KEY_A, { Origin: "https://claude.ai" });
  assertEquals(ok.status, 200);
  assertEquals(ok.res.headers.get("Access-Control-Allow-Origin"), "https://claude.ai");
  const pre = await handle(new Request("https://x.test/", { method: "OPTIONS", headers: { Origin: "https://claude.ai" } }), deps);
  assertEquals(pre.status, 204);
  const none = await rpc(deps, { jsonrpc: "2.0", id: 1, method: "ping" });
  assertEquals(none.res.headers.get("Access-Control-Allow-Origin"), null);
});

Deno.test("rate limit: 61st call in a minute is 429", async () => {
  const { deps } = setup();
  let last = 0;
  for (let i = 0; i < 61; i++) last = (await rpc(deps, { jsonrpc: "2.0", id: i, method: "ping" })).status;
  assertEquals(last, 429);
});

Deno.test("lookupToken: hash lookup, kind fallback, expiry, last_used throttle", async () => {
  const db = new FakeDb();
  const hash = await hashToken(KEY_A);
  db.tables.widget_tokens.push({ id: "k1", user_id: USER_A, token_hash: hash, kind: "mcp", expires_at: null, last_used_at: null });
  const lookup = makeLookupToken(db, () => NOW);
  assertEquals(await lookup(KEY_A), USER_A);
  assert(db.tables.widget_tokens[0].last_used_at); // refreshed
  const writes = () => db.calls.filter((c) => c.op === "update").length;
  const before = writes();
  assertEquals(await lookup(KEY_A), USER_A);
  assertEquals(writes(), before); // fresh enough: no second write
  assertEquals(await lookup(KEY_B), null);
  // kind column missing -> hash-only fallback still works
  db.missingCols.add("kind");
  assertEquals(await lookup(KEY_A), USER_A);
  db.missingCols.clear();
  db.tables.widget_tokens[0].expires_at = new Date(NOW - 1000).toISOString();
  assertEquals(await lookup(KEY_A), null);
  db.tables.widget_tokens[0].expires_at = new Date(NOW + 1000).toISOString();
  assertEquals(await lookup(KEY_A), USER_A);
  db.tables.widget_tokens[0].kind = "widget";
  assertEquals(await lookup(KEY_A), null);
});

// ---------------------------------------------------------------- tools
Deno.test("list_today: explicit columns, running timer first, top 5 + N more, isolation", async () => {
  const { deps, db } = setup();
  for (let i = 0; i < 7; i++) db.tables.todos.push(todo({ id: `00000000-0000-4000-8000-00000000000${i}`, title: `Task ${i}`, sort_order: i }));
  db.tables.todos.push(todo({ id: T1, title: "Write report", sort_order: 9, timer_started_at: "2026-12-12T19:00:00.000Z" }));
  db.tables.todos.push(todo({ id: T2, user_id: USER_B, title: "Other person secret" }));
  db.tables.todos.push(todo({ id: "33333333-3333-4333-8333-333333333333", title: "A due", due_date: "2026-12-20" }));
  const r = await rpc(deps, call("list_today"));
  const text: string = r.json.result.content[0].text;
  assert(text.startsWith("Timer running on Write report, 1 hour so far."), text);
  assert(text.includes("and 3 more"), text);
  assert(!text.includes("Other person secret") && !JSON.stringify(r.json).includes("Other person secret"));
  assert(!JSON.stringify(r.json).includes("A due"));
  assertEquals(r.json.result.structuredContent.todos.length, 8);
  assert(!/[0-9a-f]{8}-[0-9a-f]{4}-/.test(text) && !text.includes("2026-"), "no ids or ISO in spoken text");
  // tenant B sees only their own
  const b = await rpc(deps, call("list_today"), KEY_B);
  assertEquals(b.json.result.structuredContent.todos.map((t: { title: string }) => t.title), ["Other person secret"]);
});

Deno.test("add_todos: plan slots, duration drop notice, idempotent retry, isolation", async () => {
  const { deps, db } = setup();
  const args = {
    items: [
      { title: "Gym", time_segment: "morning", planned_start: "2026-12-12T08:00:00-05:00", duration_minutes: 60 },
      { title: "Email", duration_minutes: 20 },
    ],
  };
  const r = await rpc(deps, call("add_todos", args));
  assertEquals(r.json.result.structuredContent.created.length, 2);
  assert(r.json.result.content[0].text.includes("didn't keep the duration"));
  const gym = db.tables.todos.find((t) => t.title === "Gym")!;
  assertEquals([gym.user_id, gym.date, gym.time_segment, gym.plan_started_at, gym.plan_ended_at],
    [USER_A, "2026-12-12", "morning", "2026-12-12T13:00:00.000Z", "2026-12-12T14:00:00.000Z"]);
  const email = db.tables.todos.find((t) => t.title === "Email")!;
  assertEquals([email.time_segment, "plan_started_at" in email], ["anytime", false]);
  // retry: nothing new
  const again = await rpc(deps, call("add_todos", args));
  assertEquals(again.json.result.structuredContent.created.length, 0);
  assertEquals(db.tables.todos.length, 2);
  // the other tenant gets their own rows, not A's
  await rpc(deps, call("add_todos", { items: [{ title: "Gym" }] }), KEY_B);
  assertEquals(db.tables.todos.filter((t) => t.user_id === USER_B).length, 1);
  // validation
  assert((await rpc(deps, call("add_todos", { items: [{ title: "x", time_segment: "night" }] }))).json.result.isError);
  assert((await rpc(deps, call("add_todos", { items: [{ title: "x", planned_start: "2026-12-12T08:00:00" }] }))).json.result.isError);
  assert((await rpc(deps, call("add_todos", { items: [{ title: "x", duration_minutes: 3 }] }))).json.result.isError);
  assert((await rpc(deps, call("add_todos", { items: [] }))).json.result.isError);
  assertEquals(db.tables.todos.length, 3);
});

Deno.test("start_timer: starts, no-ops when running, reports others, refuses done, isolates tenants", async () => {
  const { deps, db } = setup();
  db.tables.todos.push(todo({ id: T1 }), todo({ id: T2, title: "Other", timer_started_at: "2026-12-12T19:00:00.000Z" }));
  const r = await rpc(deps, call("start_timer", { todo_id: T1 }));
  assert(r.json.result.content[0].text.startsWith("Started Write report."));
  assertEquals(r.json.result.structuredContent.other_running, [T2]);
  assertEquals(db.tables.todos[0].timer_started_at, new Date(NOW).toISOString());
  assertEquals(db.tables.todos[1].timer_ended_at ?? null, null); // never stops others
  const again = await rpc(deps, call("start_timer", { todo_id: T1 }));
  assertEquals(again.json.result.structuredContent.already_running, true);
  db.tables.todos.push(todo({ id: "44444444-4444-4444-8444-444444444444", is_completed: true }));
  assert((await rpc(deps, call("start_timer", { todo_id: "44444444-4444-4444-8444-444444444444" }))).json.result.isError);
  // tenant B cannot touch A's task
  const x = await rpc(deps, call("start_timer", { todo_id: T1 }), KEY_B);
  assertEquals(x.json.result.structuredContent.error, "not_found");
  assert((await rpc(deps, call("start_timer", { todo_id: "nope" }))).json.result.isError);
});

Deno.test("stop_timer: saves session, writes the deterministic focus-session moment, guards double stop", async () => {
  const { deps, db } = setup();
  db.tables.todos.push(todo({ id: T1, tags: ["work"], timer_started_at: "2026-12-12T18:30:00.000Z" }));
  const r = await rpc(deps, call("stop_timer", { todo_id: T1 }));
  assertEquals(r.json.result.content[0].text, "Stopped Write report at 1h 30m.");
  const t = db.tables.todos[0];
  assertEquals([t.timer_started_at, t.timer_ended_at, t.timer_seconds, t.is_completed], [null, "2026-12-12T20:00:00.000Z", 5400, false]);
  assertEquals(db.tables.moments.length, 1);
  const m = db.tables.moments[0];
  assertEquals(m.id, await stableWriteUuid("focus-session", T1, "2026-12-12T18:30:00.000Z"));
  assertEquals([m.user_id, m.date, m.text, m.tags, m.timer_seconds], [USER_A, "2026-12-12", "Write report", ["focus-session", `todo-session:${T1}`, "work"], 5400]);
  assert(!("photos" in m));
  // second stop: nothing running
  const twice = await rpc(deps, call("stop_timer", { todo_id: T1 }));
  assert(twice.json.result.isError);
  assertEquals(db.tables.moments.length, 1);
  // tenant isolation
  db.tables.todos.push(todo({ id: T2, timer_started_at: "2026-12-12T19:00:00.000Z" }));
  const x = await rpc(deps, call("stop_timer", { todo_id: T2 }), KEY_B);
  assertEquals(x.json.result.structuredContent.error, "not_found");
  assertEquals(db.tables.todos[1].timer_started_at, "2026-12-12T19:00:00.000Z");
});

Deno.test("stop_timer: a stale snapshot (0 rows after the moment) says already stopped and keeps the moment", async () => {
  const { deps, db } = setup();
  db.tables.todos.push(todo({ id: T1, timer_started_at: "2026-12-12T18:30:00.000Z" }));
  // simulate another client restarting the timer between our read and write
  const orig = db.from.bind(db);
  let swapped = false;
  db.from = (table: string) => {
    const q = orig(table);
    if (table === "todos" && !swapped) {
      const run = q.run.bind(q);
      q.run = () => {
        if (q.op === "update") {
          swapped = true;
          db.tables.todos[0].timer_started_at = "2026-12-12T19:45:00.000Z";
        }
        return run();
      };
    }
    return q;
  };
  const r = await rpc(deps, call("stop_timer", { todo_id: T1 }));
  assertEquals(r.json.result.structuredContent.error, "not_found");
  assert(r.json.result.content[0].text.includes("already stopped"));
  assertEquals(r.json.result.structuredContent.moment_saved, true);
  assertEquals(db.tables.moments.length, 1); // same deterministic id the other writer uses; kept
  assertEquals(db.tables.todos[0].timer_started_at, "2026-12-12T19:45:00.000Z");
});

Deno.test("stop_timer complete=true marks done, patches parent, minutes_worked corrects", async () => {
  const { deps, db } = setup();
  const PARENT = "55555555-5555-4555-8555-555555555555";
  db.tables.todos.push(todo({ id: PARENT, title: "Parent", due_date: "2026-12-30" }));
  db.tables.todos.push(todo({ id: T1, parent_due_id: PARENT, timer_started_at: "2026-12-12T18:00:00.000Z" }));
  const r = await rpc(deps, call("stop_timer", { todo_id: T1, complete: true, minutes_worked: 90 }));
  assertEquals(r.json.result.content[0].text, "Done. Write report, 1h 30m.");
  const t = db.tables.todos[1];
  assertEquals([t.is_completed, t.progress, t.timer_seconds], [true, 100, 5400]);
  assertEquals([db.tables.todos[0].is_completed, db.tables.todos[0].progress], [true, 100]);
  assertEquals(db.tables.moments.length, 0); // same-day complete keeps the span on the todo
});

Deno.test("log_done: creates a finished todo with exact seconds, idempotent, isolates tenants", async () => {
  const { deps, db } = setup();
  const args = { title: "Deep work", started_at: "2026-12-12T09:00:00-05:00", duration_minutes: 120 };
  const r = await rpc(deps, call("log_done", args));
  assertEquals(r.json.result.content[0].text, "Logged 2 hours on Deep work, 9:00 AM to 11:00 AM.");
  const t = db.tables.todos[0];
  assertEquals(
    [t.user_id, t.date, t.time_segment, t.timer_started_at, t.timer_ended_at, t.timer_seconds, t.is_completed, t.progress, t.plan_started_at],
    [USER_A, "2026-12-12", "morning", "2026-12-12T14:00:00.000Z", "2026-12-12T16:00:00.000Z", 7200, true, 100, null],
  );
  assertEquals(db.tables.moments.length, 0); // no moment: avoids double render
  await rpc(deps, call("log_done", args));
  assertEquals(db.tables.todos.length, 1);
  await rpc(deps, call("log_done", args), KEY_B);
  assertEquals(db.tables.todos.length, 2);
  // inconsistent pair, naive time, future end
  assert((await rpc(deps, call("log_done", { ...args, ended_at: "2026-12-12T10:00:00-05:00" }))).json.result.isError);
  assert((await rpc(deps, call("log_done", { ...args, started_at: "2026-12-12T09:00:00" }))).json.result.isError);
  assert((await rpc(deps, call("log_done", { title: "x", started_at: "2026-12-12T14:00:00-05:00", duration_minutes: 120 }))).json.result.isError);
});

Deno.test("log_done with todo_id applies the past-slot patch; not_found for another tenant's task", async () => {
  const { deps, db } = setup();
  db.tables.todos.push(todo({ id: T1, plan_started_at: "2026-12-12T14:00:00.000Z", plan_ended_at: "2026-12-12T15:00:00.000Z" }));
  const args = { title: "ignored", todo_id: T1, started_at: "2026-12-12T09:00:00-05:00", ended_at: "2026-12-12T10:00:00-05:00" };
  const r = await rpc(deps, call("log_done", args));
  assert(!r.json.result.isError, JSON.stringify(r.json));
  const t = db.tables.todos[0];
  assertEquals([t.timer_seconds, t.is_completed, t.progress, t.plan_started_at, t.plan_ended_at], [3600, true, 100, null, null]);
  const x = await rpc(deps, call("log_done", args), KEY_B);
  assertEquals(x.json.result.structuredContent.error, "not_found");
  db.tables.todos.push(todo({ id: T2, timer_started_at: "2026-12-12T19:00:00.000Z" }));
  assertEquals((await rpc(deps, call("log_done", { ...args, todo_id: T2 }))).json.result.structuredContent.error, "timer_running");
});

Deno.test("complete_todo: toggles, stops a running timer first, isolates tenants", async () => {
  const { deps, db } = setup();
  db.tables.todos.push(todo({ id: T1 }), todo({ id: T2, title: "Timed", timer_started_at: "2026-12-12T19:00:00.000Z" }));
  const r = await rpc(deps, call("complete_todo", { todo_id: T1 }));
  assertEquals(r.json.result.content[0].text, "Checked off Write report.");
  assertEquals([db.tables.todos[0].is_completed, db.tables.todos[0].progress], [true, 100]);
  await rpc(deps, call("complete_todo", { todo_id: T1, done: false }));
  assertEquals([db.tables.todos[0].is_completed, db.tables.todos[0].progress], [false, 0]);
  const timed = await rpc(deps, call("complete_todo", { todo_id: T2 }));
  assertEquals(timed.json.result.content[0].text, "Done. Timed, 1 hour.");
  assertEquals(db.tables.todos[1].timer_seconds, 3600);
  const x = await rpc(deps, call("complete_todo", { todo_id: T1 }), KEY_B);
  assertEquals(x.json.result.structuredContent.error, "not_found");
});

Deno.test("log_moment: untagged note, null timer_seconds, rejects durations, idempotent, isolated", async () => {
  const { deps, db } = setup();
  const r = await rpc(deps, call("log_moment", { text: "Met Sam for coffee", at: "2026-12-12T10:30:00-05:00" }));
  assertEquals(r.json.result.content[0].text, "Saved a note at 10:30 AM.");
  const m = db.tables.moments[0];
  assertEquals([m.user_id, m.date, m.text, m.tags, m.timer_started_at, m.timer_ended_at, m.timer_seconds],
    [USER_A, "2026-12-12", "Met Sam for coffee", [], "2026-12-12T15:30:00.000Z", null, null]);
  await rpc(deps, call("log_moment", { text: "Met Sam for coffee", at: "2026-12-12T10:30:00-05:00" }));
  assertEquals(db.tables.moments.length, 1);
  await rpc(deps, call("log_moment", { text: "Met Sam for coffee", at: "2026-12-12T10:30:00-05:00" }), KEY_B);
  assertEquals(db.tables.moments.length, 2);
  for (const bad of [{ duration_minutes: 60 }, { ended_at: "2026-12-12T11:00:00-05:00" }, { minutes: 5 }]) {
    const e = await rpc(deps, call("log_moment", { text: "x", ...bad }));
    assertEquals(e.json.result.structuredContent.error, "duration_not_allowed");
  }
  assert((await rpc(deps, call("log_moment", { text: "x".repeat(2001) }))).json.result.isError);
  assert((await rpc(deps, call("log_moment", { text: "   " }))).json.result.isError);
  assertEquals(db.tables.moments.length, 2);
});

Deno.test("db failures return a generic tool error and never leak the driver message", async () => {
  const { deps, db } = setup();
  db.failTables.add("todos");
  const r = await rpc(deps, call("list_today"));
  assertEquals(r.json.result.isError, true);
  assert(!JSON.stringify(r.json).includes("boom"));
});

Deno.test("focus-session moment id is canonical-UTC and matches the client (golden vector)", async () => {
  // Postgres may return timer_started_at as +00:00; the id must still use toISOString().
  const { deps, db } = setup();
  db.tables.todos.push(todo({ id: T1, timer_started_at: "2026-06-10T15:00:00+00:00" }));
  const later = { ...deps, now: () => Date.parse("2026-06-10T16:00:00Z") };
  await rpc(later, call("stop_timer", { todo_id: T1 }));
  // Expected value computed with stableWriteUuid from src/lib/writeSafety.ts (vitest, origin/main).
  assertEquals(db.tables.moments[0].id, "cae9f1af-2d8a-5a33-829c-ad49adb0dfdc");
});

Deno.test("stop_timer: moment insert failure means no todo update and a retry message; retry repairs", async () => {
  const { deps, db } = setup();
  db.tables.todos.push(todo({ id: T1, timer_started_at: "2026-12-12T18:30:00.000Z" }));
  db.failTables.add("moments");
  const r = await rpc(deps, call("stop_timer", { todo_id: T1 }));
  assertEquals(r.json.result.isError, true);
  assert(r.json.result.content[0].text.includes("try again"));
  assertEquals(r.json.result.structuredContent.moment_saved, false);
  assertEquals(db.tables.todos[0].timer_started_at, "2026-12-12T18:30:00.000Z"); // untouched, still running
  assert(!db.calls.some((c) => c.table === "todos" && c.op === "update"));
  db.failTables.clear();
  const again = await rpc(deps, call("stop_timer", { todo_id: T1 }));
  assert(!again.json.result.isError);
  assertEquals(again.json.result.structuredContent.moment_saved, true);
  assertEquals(db.tables.moments.length, 1);
  // a pre-existing moment (23505) counts as saved
  db.tables.todos.push(todo({ id: T2, timer_started_at: "2026-12-12T18:30:00.000Z" }));
  db.tables.moments.length = 0;
  db.tables.moments.push({ id: await stableWriteUuid("focus-session", T2, "2026-12-12T18:30:00.000Z"), user_id: USER_A });
  const dup = await rpc(deps, call("stop_timer", { todo_id: T2 }));
  assertEquals(dup.json.result.structuredContent.moment_saved, true);
  assertEquals(db.tables.moments.length, 1);
});
