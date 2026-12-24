// Run: deno test --no-check supabase/functions/day-split/handler.test.ts
import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  createSplitLimiter, handleDaySplit, MAX_BODY_BYTES, MAX_DAY_TEXT, MAX_SPLIT_GROUPS, parseSplitInput,
  SPLITS_PER_HOUR, SPLITS_PER_MINUTE, type SplitDeps, validateSplitOutput,
} from "./handler.ts";

// Synthetic input only.
const groups = [
  { index: 0, start: "11:02", end: "11:31", place: null, photos: 3 },
  { index: 1, start: "13:05", end: null, place: "Joe Coffee", photos: 2 },
];
const body = { text: "Library, then lunch", lang: "en", groups };

function deps(opts: { authorized?: boolean; reply?: Response; now?: () => number } = {}) {
  const calls: unknown[] = [];
  const d: SplitDeps = {
    authorize: (h) => Promise.resolve((opts.authorized ?? true) ? `user-${h.slice(7)}` : null),
    limiter: createSplitLimiter(opts.now),
    complete: (messages) => {
      calls.push(messages);
      return Promise.resolve(opts.reply ?? Response.json({
        choices: [{ message: { tool_calls: [{ function: { arguments: JSON.stringify({ captions: [
          { index: 0, caption: "Library", place: null }, { index: 1, caption: "Lunch", place: null },
        ] }) } }] } }],
      }));
    },
  };
  return { d, calls };
}

const post = (b: unknown, auth: string | null = "Bearer user-jwt") =>
  new Request("http://x/day-split", { method: "POST", headers: auth ? { Authorization: auth } : {}, body: JSON.stringify(b) });

Deno.test("rejects a request without a Bearer token, before any model call", async () => {
  const { d, calls } = deps();
  assertEquals((await handleDaySplit(post(body, null), d)).status, 401);
  assertEquals((await handleDaySplit(post(body, "Basic abc"), d)).status, 401);
  assertEquals(calls.length, 0);
});

Deno.test("rejects a token that is not a signed-in user", async () => {
  const { d, calls } = deps({ authorized: false });
  assertEquals((await handleDaySplit(post(body), d)).status, 401);
  assertEquals(calls.length, 0);
});

Deno.test("validates and caps the input", () => {
  assertEquals(parseSplitInput({ ...body, text: "x".repeat(MAX_DAY_TEXT + 1) }), "Text too long");
  assertEquals(parseSplitInput({ ...body, text: "  " }), "Missing text");
  assertEquals(parseSplitInput({ ...body, lang: "fr" }), "Invalid lang");
  assertEquals(parseSplitInput({ ...body, groups: Array.from({ length: MAX_SPLIT_GROUPS + 1 }, (_, i) => ({ ...groups[0], index: i })) }), "Too many groups");
  assertEquals(parseSplitInput({ ...body, groups: [{ ...groups[0], start: "25:00" }] }), "Invalid time");
  assertEquals(parseSplitInput({ ...body, groups: [{ ...groups[0], index: 3 }] }), "Invalid group");
  assertEquals(parseSplitInput({ ...body, groups: [{ ...groups[0], photos: -1 }] }), "Invalid photos");
});

Deno.test("a bad body is a 400 and never reaches the model", async () => {
  const { d, calls } = deps();
  assertEquals((await handleDaySplit(post({ text: "hi" }), d)).status, 400);
  assertEquals(calls.length, 0);
});

Deno.test("returns validated captions in index order", async () => {
  const { d } = deps();
  const res = await handleDaySplit(post(body), d);
  assertEquals(res.status, 200);
  assertEquals((await res.json()).captions.map((c: { caption: string }) => c.caption), ["Library", "Lunch"]);
});

Deno.test("a reply with the wrong number of captions is a 502", async () => {
  const reply = Response.json({ choices: [{ message: { tool_calls: [{ function: { arguments: '{"captions":[{"index":0,"caption":"x","place":null}]}' } }] } }] });
  const { d } = deps({ reply });
  assertEquals((await handleDaySplit(post(body), d)).status, 502);
});

Deno.test("validateSplitOutput rejects malformed JSON and repeated indexes", () => {
  assertEquals(validateSplitOutput("{", 1), null);
  assertEquals(validateSplitOutput({ captions: [{ index: 0, caption: "a" }, { index: 0, caption: "b" }] }, 2), null);
  const ok = validateSplitOutput({ captions: [{ index: 0, caption: "y".repeat(500), place: null }] }, 1);
  assert(ok && ok.captions[0].caption!.length === 200);
});

Deno.test("an oversized body is a 413 and never reaches the model", async () => {
  const { d, calls } = deps();
  const big = { ...body, text: "x".repeat(MAX_BODY_BYTES + 1) };
  assertEquals((await handleDaySplit(post(big), d)).status, 413);
  assertEquals(calls.length, 0);
});

Deno.test("rate limit: per user per minute, with Retry-After, before any model call", async () => {
  let t = 1_000_000;
  const { d, calls } = deps({ now: () => t });
  for (let i = 0; i < SPLITS_PER_MINUTE; i++) assertEquals((await handleDaySplit(post(body), d)).status, 200);
  const blocked = await handleDaySplit(post(body), d);
  assertEquals(blocked.status, 429);
  assert(Number(blocked.headers.get("Retry-After")) > 0);
  assertEquals(calls.length, SPLITS_PER_MINUTE);
  // Another user is not affected.
  assertEquals((await handleDaySplit(post(body, "Bearer other-jwt"), d)).status, 200);
  // A minute later the first user may split again.
  t += 60_000;
  assertEquals((await handleDaySplit(post(body), d)).status, 200);
});

Deno.test("rate limit: per user per hour", () => {
  let t = 0;
  const limiter = createSplitLimiter(() => t);
  for (let i = 0; i < SPLITS_PER_HOUR; i++) {
    assertEquals(limiter.hit("u"), 0);
    t += 11_000; // stays under the per-minute cap
  }
  assert(limiter.hit("u") > 0);
  t += 60 * 60_000;
  assertEquals(limiter.hit("u"), 0);
});

Deno.test("an invalid body does not use up the limit", async () => {
  const { d } = deps();
  for (let i = 0; i < SPLITS_PER_MINUTE + 2; i++) assertEquals((await handleDaySplit(post({ text: "hi" }), d)).status, 400);
  assertEquals((await handleDaySplit(post(body), d)).status, 200);
});
