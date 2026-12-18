// Run: deno test --no-check --allow-env supabase/functions/google-calendar-sync/handler.test.ts
import { assert, assertEquals, assertFalse } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { requireUser } from "../_shared/auth.ts";
import { handle, type Deps } from "./handler.ts";

const ACCESS = "ya29.SECRET-ACCESS-TOKEN";
const REFRESH = "1//SECRET-REFRESH-TOKEN";

type Call = { url: string; init?: RequestInit };

function setup(opts: {
  googleStatus?: number;
  googleBody?: unknown;
  expired?: boolean;
  refreshResponse?: { status: number; body: unknown };
  authenticate?: Deps["authenticate"];
} = {}) {
  const calls: Call[] = [];
  const logs: string[] = [];
  const deleted: string[] = [];
  const deps: Deps = {
    authenticate: opts.authenticate ?? (async () => ({ userId: "user-1" })),
    admin: () => ({
      from: () => ({
        select: () => ({
          eq: () => ({
            single: async () => ({
              data: {
                access_token: ACCESS,
                refresh_token: REFRESH,
                expires_at: new Date(Date.now() + (opts.expired ? -1000 : 3600_000)).toISOString(),
              },
              error: null,
            }),
          }),
        }),
        update: () => ({ eq: async () => ({ error: null }) }),
        delete: () => ({ eq: async (_col: string, id: string) => { deleted.push(id); return { error: null }; } }),
      }),
    }),
    fetch: (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, init });
      if (url.startsWith("https://oauth2.googleapis.com/token")) {
        const r = opts.refreshResponse ?? { status: 200, body: { access_token: "new", expires_in: 3600 } };
        return new Response(JSON.stringify(r.body), { status: r.status });
      }
      return new Response(JSON.stringify(opts.googleBody ?? { id: "e1", etag: '"v2"', updated: "u" }), {
        status: opts.googleStatus ?? 200,
      });
    }) as typeof fetch,
    env: () => "x",
    log: (m) => logs.push(m),
  };
  return { deps, calls, logs, deleted };
}

const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request("https://fn.test/google-calendar-sync", {
    method: "POST",
    headers: { Authorization: "Bearer jwt", "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });

const patch = { summary: "Renamed", start: { dateTime: "2026-03-10T10:00:00Z" }, end: { dateTime: "2026-03-10T11:00:00Z" } };

Deno.test("update PATCHes Google with If-Match and the whitelisted patch", async () => {
  const { deps, calls } = setup();
  const res = await handle(post({ action: "update", eventId: "e1", etag: '"v1"', patch: { ...patch, attendees: [] } }), deps);
  assertEquals(res.status, 200);
  assertEquals(await res.json(), { event: { id: "e1", etag: '"v2"', updated: "u" } });
  const call = calls.at(-1)!;
  assertEquals(call.init?.method, "PATCH");
  assertEquals((call.init?.headers as Record<string, string>)["If-Match"], '"v1"');
  assertEquals((call.init?.headers as Record<string, string>).Authorization, `Bearer ${ACCESS}`);
  assertEquals(JSON.parse(String(call.init?.body)), patch);
  assert(call.url.endsWith("/calendars/primary/events/e1"));
});

Deno.test("update without an etag is a 400 and never reaches Google", async () => {
  const { deps, calls } = setup();
  const res = await handle(post({ action: "update", eventId: "e1", patch }), deps);
  assertEquals(res.status, 400);
  assertEquals(calls.length, 0);
});

Deno.test("update encodes the event id in the path", async () => {
  const { deps, calls } = setup();
  await handle(post({ action: "update", eventId: "a/b?c", etag: '"v1"', patch }), deps);
  assert(calls.at(-1)!.url.endsWith("/events/a%2Fb%3Fc"));
});

Deno.test("Google 412 becomes {conflict:true}", async () => {
  const { deps } = setup({ googleStatus: 412, googleBody: { error: { message: "secret provider text" } } });
  const res = await handle(post({ action: "update", eventId: "e1", etag: '"v1"', patch }), deps);
  assertEquals(res.status, 200);
  assertEquals(await res.json(), { conflict: true });
});

Deno.test("Google 404 and 410 become {gone:true}", async () => {
  for (const status of [404, 410]) {
    const { deps } = setup({ googleStatus: status });
    const res = await handle(post({ action: "update", eventId: "e1", etag: '"v1"', patch }), deps);
    assertEquals(res.status, 200);
    assertEquals(await res.json(), { gone: true });
  }
});

Deno.test("Google 500 gives a sanitized 502 and logs no token or provider payload", async () => {
  const { deps, logs } = setup({
    googleStatus: 500,
    googleBody: { error: { message: `boom ${ACCESS} private-event-title` } },
  });
  const res = await handle(post({ action: "update", eventId: "e1", etag: '"v1"', patch }), deps);
  assertEquals(res.status, 502);
  const text = await res.text();
  assertEquals(JSON.parse(text), { error: "update failed", status: 500 });
  for (const leaked of [ACCESS, REFRESH, "boom", "private-event-title"]) {
    assertFalse(text.includes(leaked));
    assertFalse(logs.join("\n").includes(leaked));
  }
  assertEquals(logs, ["google-calendar-sync update status=500"]);
});

Deno.test("delete treats 404 and 410 as success, and still fails on 500", async () => {
  for (const status of [404, 410]) {
    const { deps } = setup({ googleStatus: status });
    const res = await handle(post({ action: "delete", eventId: "e1" }), deps);
    assertEquals(res.status, 200);
    assertEquals(await res.json(), { success: true });
  }
  const { deps } = setup({ googleStatus: 500 });
  assertEquals((await handle(post({ action: "delete", eventId: "e1" }), deps)).status, 502);
});

Deno.test("delete encodes the event id", async () => {
  const { deps, calls } = setup({ googleStatus: 204 });
  await handle(post({ action: "delete", eventId: "../x?y" }), deps);
  assert(calls.at(-1)!.url.endsWith("/events/..%2Fx%3Fy"));
});

Deno.test("list returns etag and the attendee/recurrence fields", async () => {
  const { deps } = setup({
    googleBody: {
      items: [{
        id: "e1", summary: "S", etag: '"v1"', updated: "2026-03-01T00:00:00Z",
        start: { dateTime: "2026-03-10T09:00:00Z" }, end: { dateTime: "2026-03-10T10:00:00Z" },
        recurringEventId: "series", attendees: [{ email: "a@example.com" }], organizer: { self: true },
        creator: { email: "private@example.com" },
      }],
    },
  });
  const res = await handle(post({ action: "list", date: "2026-03-10" }), deps);
  const { events } = await res.json();
  assertEquals(events[0], {
    id: "e1", title: "S", start: "2026-03-10T09:00:00Z", end: "2026-03-10T10:00:00Z", allDay: false,
    etag: '"v1"', updated: "2026-03-01T00:00:00Z", recurringEventId: "series",
    hasAttendees: true, organizerSelf: true,
  });
});

Deno.test("a missing Authorization header is a 401 (real requireUser)", async () => {
  const { deps, calls } = setup({
    authenticate: async (req) => {
      const a = await requireUser(req);
      return a instanceof Response ? a : { userId: a.user.id };
    },
  });
  const req = new Request("https://fn.test", { method: "POST", body: JSON.stringify({ action: "list" }) });
  const res = await handle(req, deps);
  assertEquals(res.status, 401);
  assertEquals(await res.json(), { error: "Unauthorized" });
  assertEquals(calls.length, 0);
});

Deno.test("an invalid JWT (authenticate rejects) is a 401 and nothing else runs", async () => {
  const { deps, calls } = setup({
    authenticate: async () => new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 }),
  });
  const res = await handle(post({ action: "list", date: "2026-03-10" }), deps);
  assertEquals(res.status, 401);
  assertEquals(calls.length, 0);
});

Deno.test("a revoked refresh token (invalid_grant) is a typed 401 reconnect", async () => {
  const { deps, logs } = setup({
    expired: true,
    refreshResponse: { status: 400, body: { error: "invalid_grant", error_description: `Token has been revoked ${REFRESH}` } },
  });
  const res = await handle(post({ action: "list", date: "2026-03-10" }), deps);
  assertEquals(res.status, 401);
  const text = await res.text();
  assertEquals(JSON.parse(text), { error: "reconnect" });
  assertFalse(text.includes(REFRESH));
  assertFalse(logs.join("\n").includes(REFRESH));
});

Deno.test("create forwards only whitelisted fields", async () => {
  const { deps, calls } = setup();
  const res = await handle(post({
    action: "create",
    event: {
      summary: "x", attendees: [{ email: "a@example.com" }], conferenceData: {},
      start: { dateTime: "2026-03-10T10:00:00Z" }, end: { dateTime: "2026-03-10T11:00:00Z" },
    },
  }), deps);
  assertEquals(res.status, 200);
  assertEquals(JSON.parse(String(calls.at(-1)!.init?.body)), {
    summary: "x", start: { dateTime: "2026-03-10T10:00:00Z" }, end: { dateTime: "2026-03-10T11:00:00Z" },
  });
});

Deno.test("disconnect removes the token row even when the Google grant is revoked", async () => {
  const { deps, calls, deleted } = setup({
    expired: true,
    refreshResponse: { status: 400, body: { error: "invalid_grant" } },
  });
  const res = await handle(post({ action: "disconnect" }), deps);
  assertEquals(res.status, 200);
  assertEquals(await res.json(), { success: true });
  assertEquals(deleted, ["user-1"]);
  assertEquals(calls.length, 0);
});

Deno.test("a refresh without expires_in still succeeds", async () => {
  const { deps } = setup({ expired: true, refreshResponse: { status: 200, body: { access_token: "new" } } });
  const res = await handle(post({ action: "list", date: "2026-03-10" }), deps);
  assertEquals(res.status, 200);
});

Deno.test("a forged action cannot inject a newline into the log", async () => {
  const { deps, logs } = setup();
  // The token lookup throws a plain Error, so the handler logs the action as "unexpected".
  deps.admin = (() => ({ from: () => { throw new Error("db down"); } })) as unknown as Deps["admin"];
  const res = await handle(post({ action: "list\ngoogle-calendar-sync fake line" }), deps);
  assertEquals(res.status, 500);
  assertEquals(logs.length, 1);
  assertFalse(logs[0].includes("\n"));
});
