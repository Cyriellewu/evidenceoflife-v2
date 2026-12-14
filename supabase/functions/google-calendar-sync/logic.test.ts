// Run: deno test --no-check supabase/functions/google-calendar-sync/logic.test.ts
import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  encodeId,
  isInvalidGrant,
  isValidTimeZone,
  mapGoogleStatus,
  sanitizeCreate,
  sanitizePatch,
  SyncError,
} from "./logic.ts";

Deno.test("encodeId escapes path traversal and rejects empty/non-string", () => {
  assertEquals(encodeId("a/b?x=1#y"), "a%2Fb%3Fx%3D1%23y");
  assertEquals(encodeId("../events"), "..%2Fevents");
  assertEquals(encodeId(""), null);
  assertEquals(encodeId(42), null);
  assertEquals(encodeId("x".repeat(2000)), null);
});

Deno.test("isValidTimeZone accepts IANA names only", () => {
  assert(isValidTimeZone("Europe/London"));
  assert(isValidTimeZone("America/Los_Angeles"));
  assert(isValidTimeZone("UTC"));
  assert(!isValidTimeZone("Mars/Olympus"));
  assert(!isValidTimeZone("../etc"));
  assert(!isValidTimeZone(""));
  assert(!isValidTimeZone(null));
});

Deno.test("sanitizeCreate drops unknown fields (attendees, conferenceData, reminders)", () => {
  const out = sanitizeCreate({
    summary: "Lunch",
    description: "d",
    location: "l",
    attendees: [{ email: "x@example.com" }],
    conferenceData: { createRequest: {} },
    reminders: { useDefault: false },
    start: { dateTime: "2026-01-01T10:00:00Z", timeZone: "UTC", extra: 1 },
    end: { dateTime: "2026-01-01T11:00:00Z" },
  });
  assertEquals(out, {
    summary: "Lunch",
    description: "d",
    location: "l",
    start: { dateTime: "2026-01-01T10:00:00Z", timeZone: "UTC" },
    end: { dateTime: "2026-01-01T11:00:00Z" },
  });
});

Deno.test("sanitizeCreate rejects missing or malformed times", () => {
  assertEquals(sanitizeCreate(null), null);
  assertEquals(sanitizeCreate({ summary: "x" }), null);
  assertEquals(
    sanitizeCreate({ start: { dateTime: "tomorrow" }, end: { dateTime: "2026-01-01T11:00:00Z" } }),
    null,
  );
});

Deno.test("sanitizePatch keeps only summary/start/end and applies timeZone", () => {
  const out = sanitizePatch({
    summary: "Renamed",
    attendees: [],
    status: "cancelled",
    timeZone: "Europe/London",
    start: { dateTime: "2026-01-01T10:00:00+00:00" },
    end: { dateTime: "2026-01-01T11:00:00+00:00" },
  });
  assertEquals(out, {
    summary: "Renamed",
    start: { dateTime: "2026-01-01T10:00:00+00:00", timeZone: "Europe/London" },
    end: { dateTime: "2026-01-01T11:00:00+00:00", timeZone: "Europe/London" },
  });
});

Deno.test("sanitizePatch rejects bad tz, inverted range, empty patch", () => {
  assertEquals(sanitizePatch({ summary: "x", timeZone: "Nope/Zone" }), null);
  assertEquals(
    sanitizePatch({
      start: { dateTime: "2026-01-01T11:00:00Z" },
      end: { dateTime: "2026-01-01T10:00:00Z" },
    }),
    null,
  );
  assertEquals(sanitizePatch({ attendees: [] }), null);
  assertEquals(sanitizePatch({ summary: 5 }), null);
});

Deno.test("mapGoogleStatus maps conflict/gone/reconnect without payloads", () => {
  assertEquals(mapGoogleStatus(412), "conflict");
  assertEquals(mapGoogleStatus(404), "gone");
  assertEquals(mapGoogleStatus(410), "gone");
  assertEquals(mapGoogleStatus(401), "reconnect");
  assertEquals(mapGoogleStatus(500), "upstream");
});

Deno.test("isInvalidGrant detects refresh revocation", () => {
  assert(isInvalidGrant({ error: "invalid_grant", error_description: "Token revoked" }));
  assert(!isInvalidGrant({ error: "other" }));
  assert(!isInvalidGrant(null));
});

Deno.test("SyncError message contains only action and status", () => {
  const e = new SyncError("update", 403);
  assertEquals(e.message, "update failed (403)");
});
