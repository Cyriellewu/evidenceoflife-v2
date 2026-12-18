// Pure helpers for google-calendar-sync (no Deno/network APIs, unit-testable).

export type TimeSpec = { dateTime?: string; date?: string; timeZone?: string };

export type EventWrite = {
  summary?: string;
  description?: string;
  location?: string;
  start?: TimeSpec;
  end?: TimeSpec;
};

const MAX_TEXT = 8192;
const MAX_ID = 1024;

/** Safe path segment for a Google event/calendar id. */
export function encodeId(value: unknown): string | null {
  if (typeof value !== "string" || value.length === 0 || value.length > MAX_ID) return null;
  return encodeURIComponent(value);
}

export function isValidTimeZone(tz: unknown): tz is string {
  if (typeof tz !== "string" || tz.length === 0 || tz.length > 64) return false;
  if (!/^[A-Za-z0-9_+\-/]+$/.test(tz)) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function cleanText(v: unknown): string | undefined {
  return typeof v === "string" ? v.slice(0, MAX_TEXT) : undefined;
}

/** RFC3339 with explicit offset or Z (what Google requires for dateTime). */
function isRfc3339DateTime(v: unknown): v is string {
  return (
    typeof v === "string" &&
    v.length <= 40 &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(v) &&
    Number.isFinite(Date.parse(v))
  );
}

function cleanTime(v: unknown, fallbackTz?: string): TimeSpec | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (o.dateTime !== undefined) {
    if (!isRfc3339DateTime(o.dateTime)) return null;
    const out: TimeSpec = { dateTime: o.dateTime };
    const tz = o.timeZone ?? fallbackTz;
    if (tz !== undefined) {
      if (!isValidTimeZone(tz)) return null;
      out.timeZone = tz;
    }
    return out;
  }
  if (typeof o.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.date)) {
    return { date: o.date };
  }
  return null;
}

/** Whitelist client JSON for `create`. Returns null when invalid. */
export function sanitizeCreate(input: unknown): EventWrite | null {
  if (!input || typeof input !== "object") return null;
  const o = input as Record<string, unknown>;
  const out: EventWrite = {};
  const summary = cleanText(o.summary);
  if (summary !== undefined) out.summary = summary;
  const description = cleanText(o.description);
  if (description !== undefined) out.description = description;
  const location = cleanText(o.location);
  if (location !== undefined) out.location = location;
  const start = cleanTime(o.start);
  const end = cleanTime(o.end);
  if (!start || !end) return null;
  out.start = start;
  out.end = end;
  return out;
}

/**
 * Whitelist client patch for `update`: summary, start, end, timeZone only.
 * Returns null when invalid or empty.
 */
export function sanitizePatch(input: unknown): EventWrite | null {
  if (!input || typeof input !== "object") return null;
  const o = input as Record<string, unknown>;
  let tz: string | undefined;
  if (o.timeZone !== undefined) {
    if (!isValidTimeZone(o.timeZone)) return null;
    tz = o.timeZone;
  }
  const out: EventWrite = {};
  if (o.summary !== undefined) {
    if (typeof o.summary !== "string") return null;
    out.summary = o.summary.slice(0, MAX_TEXT);
  }
  if (o.start !== undefined) {
    const s = cleanTime(o.start, tz);
    if (!s) return null;
    out.start = s;
  }
  if (o.end !== undefined) {
    const e = cleanTime(o.end, tz);
    if (!e) return null;
    out.end = e;
  }
  if (out.start?.dateTime && out.end?.dateTime) {
    if (Date.parse(out.end.dateTime) <= Date.parse(out.start.dateTime)) return null;
  }
  return Object.keys(out).length > 0 ? out : null;
}

export type SyncErrorKind = "reconnect" | "conflict" | "gone" | "upstream";

/** Map a Google HTTP status to a typed result; never includes provider payloads. */
export function mapGoogleStatus(status: number): SyncErrorKind {
  if (status === 412) return "conflict";
  if (status === 404 || status === 410) return "gone";
  if (status === 401) return "reconnect";
  return "upstream";
}

export function isInvalidGrant(data: unknown): boolean {
  return !!data && typeof data === "object" && (data as { error?: unknown }).error === "invalid_grant";
}

/** Thrown with only non-sensitive context. */
export class SyncError extends Error {
  constructor(public action: string, public status: number, public kind: SyncErrorKind = "upstream") {
    super(`${action} failed (${status})`);
  }
}
