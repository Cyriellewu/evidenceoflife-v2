// Run: deno test --no-check supabase/functions/geo/handler.test.ts
import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  BATCH_BUDGET_MS,
  createUpstreamGate,
  fetchNominatim,
  type GeoDeps,
  handleGeo,
  MAX_BOUNDARY_CITIES,
  MAX_RECLASSIFY_PLACES,
  NOMINATIM_HEADERS,
} from "./handler.ts";

type Call = { url: string; init?: RequestInit };

function setup(opts: {
  respond?: (url: string, n: number) => Response | Promise<Response>;
  clockStepMs?: number;
} = {}) {
  const calls: Call[] = [];
  const logs: string[] = [];
  const updates: Array<Record<string, unknown>> = [];
  let gates = 0;
  let clock = 0;
  const deps: GeoDeps = {
    fetch: async (url, init) => {
      calls.push({ url, init });
      clock += opts.clockStepMs ?? 0;
      return opts.respond
        ? await opts.respond(url, calls.length)
        : new Response("[]", { status: 200 });
    },
    sleep: (ms) => { clock += ms; return Promise.resolve(); },
    now: () => clock,
    log: (m) => logs.push(m),
    gate: () => { gates++; return Promise.resolve(); },
    admin: () => ({
      from: () => ({
        update: (values) => ({
          eq: () => ({ eq: () => ({ eq: () => { updates.push(values); return Promise.resolve({ error: null }); } }) }),
        }),
      }),
    }),
  };
  return { deps, calls, logs, updates, gates: () => gates };
}

const QUERY = "secret cafe query";

Deno.test("search: upstream non-OK returns 200 with empty results and logs only the status", async () => {
  const t = setup({ respond: () => new Response("<html>blocked</html>", { status: 403 }) });
  const res = await handleGeo({ type: "search", q: QUERY, lat: 51.5, lng: -0.12 }, "u1", t.deps);
  assertEquals(res.status, 200);
  assertEquals(await res.json(), { results: [] });
  assertEquals(t.calls.length, 1, "no retries against a refusing upstream");
  assertEquals(t.logs, ["geo upstream search failed: HTTP 403"]);
  for (const line of t.logs) {
    assert(!line.includes("secret") && !line.includes("51.5") && !line.includes("-0.12"));
  }
});

Deno.test("search: 429 is not retried", async () => {
  const t = setup({ respond: () => new Response("", { status: 429 }) });
  const res = await handleGeo({ type: "search", q: QUERY }, "u1", t.deps);
  assertEquals(res.status, 200);
  assertEquals(await res.json(), { results: [] });
  assertEquals(t.calls.length, 1);
});

Deno.test("search: network error returns 200 empty", async () => {
  const t = setup({ respond: () => { throw new TypeError("connection reset"); } });
  const res = await handleGeo({ type: "search", q: QUERY }, "u1", t.deps);
  assertEquals(res.status, 200);
  assertEquals(await res.json(), { results: [] });
  assertEquals(t.logs, ["geo upstream search failed: network"]);
});

Deno.test("search: success keeps the existing result shape and sends policy headers", async () => {
  const t = setup({
    respond: () =>
      Response.json([
        { display_name: "Blue Bottle, Main St, Oakland", name: "Blue Bottle", lat: "37.8", lon: "-122.27", class: "amenity", type: "cafe", address: { city: "Oakland" } },
      ]),
  });
  const res = await handleGeo({ type: "search", q: "blue bottle" }, "u1", t.deps);
  assertEquals(res.status, 200);
  assertEquals(await res.json(), {
    results: [{ name: "Blue Bottle, Oakland", lat: 37.8, lng: -122.27, category: "coffee" }],
  });
  const headers = t.calls[0].init?.headers as Record<string, string>;
  assertEquals(headers, NOMINATIM_HEADERS);
  assert(headers["User-Agent"].startsWith("EvidenceOfLife/"));
  assert(!/@/.test(headers["User-Agent"]), "no email in the User-Agent");
  assert(headers.Referer.startsWith("https://"));
  assert(t.calls[0].init?.signal instanceof AbortSignal, "upstream call has a timeout signal");
});

Deno.test("search: short query never calls upstream", async () => {
  const t = setup();
  const res = await handleGeo({ type: "search", q: "a" }, "u1", t.deps);
  assertEquals(await res.json(), { results: [] });
  assertEquals(t.calls.length, 0);
});

Deno.test("reverse: upstream non-OK returns the existing fallback shape", async () => {
  const t = setup({ respond: () => new Response("", { status: 503 }) });
  const res = await handleGeo({ type: "reverse", lat: 51.5, lng: -0.12 }, "u1", t.deps);
  assertEquals(res.status, 200);
  assertEquals(await res.json(), { name: "Current location", city: "", category: "other" });
  assertEquals(t.logs, ["geo upstream reverse failed: HTTP 503"]);
});

Deno.test("reverse: malformed JSON falls back instead of 500", async () => {
  const t = setup({ respond: () => new Response("not json", { status: 200 }) });
  const res = await handleGeo({ type: "reverse", lat: 1, lng: 2 }, "u1", t.deps);
  assertEquals(res.status, 200);
  assertEquals(await res.json(), { name: "Current location", city: "", category: "other" });
});

Deno.test("bad requests stay 4xx", async () => {
  const t = setup();
  assertEquals((await handleGeo(null, "u1", t.deps)).status, 400);
  assertEquals((await handleGeo({ type: "nope" }, "u1", t.deps)).status, 400);
  assertEquals(t.calls.length, 0);
});

Deno.test("reclassify: caps the batch, gates every upstream call, writes only found categories", async () => {
  const places = Array.from({ length: 25 }, (_, i) => ({ id: `p${i}`, name: "x", lat: 1, lng: 2 }));
  const t = setup({ respond: () => Response.json({ class: "amenity", type: "cafe" }) });
  const res = await handleGeo({ type: "reclassify", places }, "u1", t.deps);
  const body = await res.json();
  assertEquals(t.calls.length, MAX_RECLASSIFY_PLACES);
  assertEquals(t.gates(), MAX_RECLASSIFY_PLACES);
  assertEquals(body.updated.length, MAX_RECLASSIFY_PLACES);
  assertEquals(t.updates.length, MAX_RECLASSIFY_PLACES);
});

Deno.test("reclassify: stops at the first refusal instead of hammering", async () => {
  const places = Array.from({ length: 5 }, (_, i) => ({ id: `p${i}`, name: "x", lat: 1, lng: 2 }));
  const t = setup({ respond: () => new Response("", { status: 429 }) });
  const res = await handleGeo({ type: "reclassify", places }, "u1", t.deps);
  assertEquals(res.status, 200);
  assertEquals(await res.json(), { updated: [] });
  assertEquals(t.calls.length, 1);
  assertEquals(t.updates.length, 0, "no admin writes when nothing was found");
});

Deno.test("boundaries: caps the batch and respects the time budget", async () => {
  const cities = Array.from({ length: 20 }, (_, i) => ({ name: `City ${i}`, lat: 1, lng: 2 }));
  const capped = setup();
  await handleGeo({ type: "boundaries", cities }, "u1", capped.deps);
  assertEquals(capped.calls.length, MAX_BOUNDARY_CITIES);

  // Each upstream call "takes" more than half the budget: only two fit.
  const slow = setup({ clockStepMs: Math.ceil(BATCH_BUDGET_MS / 2) + 1 });
  const res = await handleGeo({ type: "boundaries", cities }, "u1", slow.deps);
  assertEquals(res.status, 200);
  assertEquals(slow.calls.length, 2);
});

Deno.test("boundaries: returns polygons and stops on upstream failure", async () => {
  const poly = { type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] };
  const t = setup({
    respond: (_url, n) =>
      n === 1
        ? Response.json([{ class: "boundary", type: "administrative", geojson: poly }])
        : new Response("", { status: 503 }),
  });
  const res = await handleGeo({
    type: "boundaries",
    cities: [{ name: "A", lat: 1, lng: 2 }, { name: "B", lat: 1, lng: 2 }, { name: "C", lat: 1, lng: 2 }],
  }, "u1", t.deps);
  assertEquals(await res.json(), { boundaries: [{ name: "A", geojson: poly }] });
  assertEquals(t.calls.length, 2);
});

Deno.test("fetchNominatim: aborts a hanging upstream after the timeout", async () => {
  const logs: string[] = [];
  const result = await fetchNominatim("/search?q=x", "search", {
    log: (m) => logs.push(m),
    fetch: (_url, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
      }),
  }, 20);
  assertEquals(result, { ok: false, status: "timeout" });
  assertEquals(logs, ["geo upstream search failed: timeout"]);
});

Deno.test("createUpstreamGate spaces calls at least minInterval apart", async () => {
  let clock = 0;
  const sleeps: number[] = [];
  const gate = createUpstreamGate(1100, () => clock, (ms) => { sleeps.push(ms); clock += ms; return Promise.resolve(); });
  // Three concurrent callers: the 2nd and 3rd each wait one full interval.
  await Promise.all([gate(), gate(), gate()]);
  assertEquals(sleeps, [1100, 1100]);
  assertEquals(clock, 2200);
  clock += 5000;
  await gate();
  assertEquals(sleeps.length, 2, "no wait once the interval has passed");
});
