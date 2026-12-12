// Run: deno test --no-check supabase/functions/eol-mcp/logic.test.ts
import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  bearerToken,
  dayKey,
  fmtDuration,
  fmtTime,
  isUuid,
  isValidTz,
  looksLikeMcpToken,
  parseIsoWithOffset,
  planLogDone,
  planMcpStop,
  segmentForHour,
  stableWriteUuid,
} from "./logic.ts";

Deno.test("stableWriteUuid is byte-identical to src/lib/writeSafety.ts (golden vectors)", async () => {
  // Expected values were produced by the client implementation.
  assertEquals(
    await stableWriteUuid("focus-session", "11111111-1111-4111-8111-111111111111", "2026-06-10T15:00:00.000Z"),
    "cae9f1af-2d8a-5a33-829c-ad49adb0dfdc",
  );
  assertEquals(await stableWriteUuid("u1", "log_moment", "hello", "2026-12-12"), "805d48db-47d3-5059-9dae-7fbcee65923a");
  assertEquals(await stableWriteUuid("a"), "ca978112-ca1b-5dca-bac2-31b39a23dc4d");
  assertEquals(await stableWriteUuid(), "e3b0c442-98fc-5c14-9afb-f4c8996fb924");
  assertEquals(await stableWriteUuid("日本語", "😀", "x"), "3f88baac-8351-545e-959f-75cb36bd4fec");
  assertEquals(await stableWriteUuid("a\u001fb", "c"), "e0dee694-aed2-5d32-bb0d-8b861c343f25");
  assert(isUuid(await stableWriteUuid("x")));
});

Deno.test("only Bearer eolm_ keys pass the prefix gate", () => {
  const good = "eolm_" + "a".repeat(43);
  assert(looksLikeMcpToken(good));
  assertEquals(bearerToken(`Bearer ${good}`), good);
  assertEquals(bearerToken(good), null);
  assertEquals(bearerToken(`Bearer eolw_${"a".repeat(43)}`), null);
  assertEquals(bearerToken(`Bearer eolm_short`), null);
  assertEquals(bearerToken(`Bearer ${good}!`), null);
  assertEquals(bearerToken(`Basic ${good}`), null);
  assertEquals(bearerToken(null), null);
  assertEquals(bearerToken(`Bearer ${"eolm_" + "a".repeat(80)}`), null);
});

Deno.test("timezone day keys use Intl, not the runtime zone", () => {
  const t = Date.parse("2026-06-10T03:30:00Z");
  assertEquals(dayKey(t, "America/New_York"), "2026-06-09");
  assertEquals(dayKey(t, "Asia/Shanghai"), "2026-06-10");
  assertEquals(dayKey(t, "UTC"), "2026-06-10");
  assert(isValidTz("Europe/London"));
  assert(!isValidTz("Mars/Base"));
  assert(!isValidTz(""));
  assertEquals(segmentForHour(9), "morning");
  assertEquals(segmentForHour(12), "afternoon");
  assertEquals(segmentForHour(19), "evening");
});

Deno.test("ISO input needs an offset; naive and impossible dates are rejected", () => {
  assert(parseIsoWithOffset("2026-12-12T09:00:00-05:00") != null);
  assert(parseIsoWithOffset("2026-12-12T14:00Z") != null);
  assertEquals(parseIsoWithOffset("2026-12-12T09:00:00"), null);
  assertEquals(parseIsoWithOffset("2026-12-12"), null);
  assertEquals(parseIsoWithOffset("2026-02-30T09:00:00Z"), null);
  assertEquals(parseIsoWithOffset(12345), null);
});

Deno.test("spoken formats", () => {
  assertEquals(fmtDuration(80 * 60), "1h 20m");
  assertEquals(fmtDuration(2 * 3600), "2 hours");
  assertEquals(fmtDuration(3600), "1 hour");
  assertEquals(fmtDuration(25 * 60), "25m");
  assertEquals(fmtDuration(10), "under a minute");
  assertEquals(fmtTime(Date.parse("2026-12-12T20:05:00Z"), "America/New_York"), "3:05 PM");
});

// ---- golden vectors from the client (planStop / buildSessionMomentDraft)
const fixtures = JSON.parse(await Deno.readTextFile(new URL("./fixtures/stop-cases.json", import.meta.url)));

for (const c of fixtures.cases) {
  Deno.test(`stop maths matches client planStop: ${c.name}`, () => {
    const res = planMcpStop({
      todo: c.todo,
      nowMs: Date.parse(c.nowISO),
      complete: c.complete,
      endedAtMs: c.endedAt ? Date.parse(c.endedAt) : null,
      minutesWorked: c.minutesWorked,
      tz: c.tz,
    });
    assert(res.ok, JSON.stringify(res));
    const p = res.plan;
    assertEquals(JSON.parse(JSON.stringify(p.todoPatch)), c.expected.todoPatch);
    assertEquals(JSON.parse(JSON.stringify(p.momentDraft)), c.expected.momentDraft);
    assertEquals(p.parentPatch, c.expected.parentPatch);
    assertEquals(p.sessionSec, c.expected.sessionSec);
    assertEquals(p.endISO, c.expected.endISO);
  });
}

Deno.test("stop refuses stopped timers, bad ends and over-claimed minutes", () => {
  const base = { id: "x", title: "t", timer_started_at: "2026-06-10T15:00:00.000Z", timer_ended_at: null, timer_seconds: 0 };
  const now = Date.parse("2026-06-10T16:00:00Z");
  const run = (o: Record<string, unknown>) =>
    planMcpStop({ todo: base, nowMs: now, complete: false, tz: "UTC", ...o } as Parameters<typeof planMcpStop>[0]);
  assertEquals(run({ todo: { ...base, timer_ended_at: "2026-06-10T15:30:00.000Z" } }), { ok: false, error: "not_running" });
  assertEquals(run({ todo: { ...base, timer_started_at: null } }), { ok: false, error: "not_running" });
  assertEquals(run({ endedAtMs: now + 10 * 60_000 }), { ok: false, error: "ended_in_future" });
  assertEquals(run({ endedAtMs: Date.parse("2026-06-10T14:00:00Z") }), { ok: false, error: "ended_before_start" });
  assertEquals(run({ minutesWorked: 120 }), { ok: false, error: "worked_exceeds_elapsed" });
});

Deno.test("log_done: exact duration, derived end, consistency, caps", () => {
  const now = Date.parse("2026-12-12T20:00:00Z");
  const start = Date.parse("2026-12-12T14:00:00Z");
  const a = planLogDone({ startedAtMs: start, durationMinutes: 90, nowMs: now });
  assert(a.ok);
  assertEquals([a.durationSec, a.endMs], [5400, start + 5400_000]);
  const b = planLogDone({ startedAtMs: start, endedAtMs: start + 3600_000, nowMs: now });
  assert(b.ok);
  assertEquals(b.durationSec, 3600);
  const ok = planLogDone({ startedAtMs: start, endedAtMs: start + 3600_000, durationMinutes: 60, nowMs: now });
  assert(ok.ok);
  assertEquals(planLogDone({ startedAtMs: start, endedAtMs: start + 3600_000, durationMinutes: 90, nowMs: now }),
    { ok: false, error: "inconsistent_end_and_duration" });
  assertEquals(planLogDone({ startedAtMs: start, nowMs: now }), { ok: false, error: "need_end_or_duration" });
  assertEquals(planLogDone({ startedAtMs: now + 1000, durationMinutes: 5, nowMs: now }), { ok: false, error: "start_in_future" });
  assertEquals(planLogDone({ startedAtMs: start, durationMinutes: 600, nowMs: now }), { ok: false, error: "end_in_future" });
  assertEquals(planLogDone({ startedAtMs: now - 31 * 86_400_000, durationMinutes: 5, nowMs: now }), { ok: false, error: "too_far_back" });
  assertEquals(planLogDone({ startedAtMs: now - 20 * 3600_000, durationMinutes: 17 * 60, nowMs: now }), { ok: false, error: "too_long" });
  assertEquals(planLogDone({ startedAtMs: start, endedAtMs: start, nowMs: now }), { ok: false, error: "end_before_start" });
});
