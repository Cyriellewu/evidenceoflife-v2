// Run: deno test --no-check supabase/functions/widget-api/logic.test.ts
import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  cleanLocation,
  cleanTitle,
  decodePhoto,
  hashToken,
  isDateKey,
  isExpired,
  looksLikeToken,
  newRawToken,
  shouldTouchLastUsed,
  TOKEN_PREFIXES,
} from "./logic.ts";

Deno.test("tokens are random, prefixed, and hashed deterministically", async () => {
  const a = newRawToken();
  const b = newRawToken();
  assert(a !== b);
  assert(looksLikeToken(a, TOKEN_PREFIXES.widget));
  assertEquals(await hashToken(a), await hashToken(a));
  assert((await hashToken(a)) !== (await hashToken(b)));
  assertEquals((await hashToken(a)).length, 64);
});

Deno.test("rejects malformed tokens", () => {
  assert(!looksLikeToken("Bearer abc", TOKEN_PREFIXES.widget));
  assert(!looksLikeToken("eolw_short", TOKEN_PREFIXES.widget));
  assert(!looksLikeToken("eolw_" + "a".repeat(40) + "!", TOKEN_PREFIXES.widget));
  assert(!looksLikeToken(undefined, TOKEN_PREFIXES.widget));
});

Deno.test("validates dates, titles and locations", () => {
  assert(isDateKey("2026-11-06"));
  assert(!isDateKey("2026-13-40"));
  assert(!isDateKey("tomorrow"));
  assertEquals(cleanTitle("  buy   milk "), "buy milk");
  assertEquals(cleanTitle(""), null);
  assertEquals(cleanTitle("x".repeat(201)), null);
  assertEquals(cleanLocation({ lat: 40.8, lng: -73.96, name: "Butler", category: "museum" }), {
    name: "Butler", lat: 40.8, lng: -73.96, category: "museum",
  });
  assertEquals(cleanLocation({ lat: 140, lng: 0 }), null);
  assertEquals(cleanLocation({ lat: 1, lng: 2, category: "<script>" })?.category, "other");
});

Deno.test("decodes photos and enforces type", () => {
  const ok = decodePhoto({ contentType: "image/jpeg", base64: btoa("abc") });
  assert(ok && !("error" in ok));
  if (ok && !("error" in ok)) assertEquals(ok.ext, "jpg");
  assertEquals(decodePhoto({ contentType: "text/html", base64: "YQ==" }), { error: "unsupported photo type" });
  assertEquals(decodePhoto(null), null);
});

Deno.test("token kinds mint their own prefix and default to widget", () => {
  assert(newRawToken().startsWith("eolw_"));
  assert(newRawToken("widget").startsWith("eolw_"));
  assert(newRawToken("mcp").startsWith("eolm_"));
});

Deno.test("an eolm_ key fails the widget check and an eolw_ key fails the mcp check", () => {
  const widget = newRawToken("widget");
  const mcp = newRawToken("mcp");
  assert(looksLikeToken(widget, TOKEN_PREFIXES.widget));
  assert(looksLikeToken(mcp, TOKEN_PREFIXES.mcp));
  assert(!looksLikeToken(mcp, TOKEN_PREFIXES.widget));
  assert(!looksLikeToken(widget, TOKEN_PREFIXES.mcp));
  assert(!looksLikeToken(mcp, ""));
});

Deno.test("expiry and last_used_at refresh rules", () => {
  const now = Date.parse("2026-12-12T12:00:00Z");
  assert(!isExpired(null, now));
  assert(!isExpired("2026-12-12T12:00:01Z", now));
  assert(isExpired("2026-12-12T12:00:00Z", now));
  assert(isExpired("2026-01-01T00:00:00Z", now));
  assert(isExpired("garbage", now));
  assert(shouldTouchLastUsed(null, now));
  assert(shouldTouchLastUsed("2026-12-12T10:59:59Z", now));
  assert(!shouldTouchLastUsed("2026-12-12T11:30:00Z", now));
});
