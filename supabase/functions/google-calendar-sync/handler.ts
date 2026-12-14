import { corsHeaders, jsonResponse } from "../_shared/auth.ts";
import {
  encodeId,
  isInvalidGrant,
  mapGoogleStatus,
  sanitizeCreate,
  sanitizePatch,
  SyncError,
} from "./logic.ts";

/** Everything the handler needs from the outside world (stubbed in tests). */
export interface Deps {
  /** Resolve the caller from the request, or return the 401/500 Response. */
  authenticate: (req: Request) => Promise<{ userId: string } | Response>;
  /** Service-role Supabase client (only the google_calendar_tokens table is used). */
  admin: () => any;
  fetch: typeof fetch;
  env: (name: string) => string | undefined;
  log: (message: string) => void;
}

async function refreshAccessToken(
  deps: Deps,
  refreshToken: string,
): Promise<{ access_token: string; expires_in: number }> {
  const res = await deps.fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: deps.env("GOOGLE_CLIENT_ID") ?? "",
      client_secret: deps.env("GOOGLE_CLIENT_SECRET") ?? "",
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.access_token) {
    if (isInvalidGrant(data)) throw new SyncError("refresh", res.status, "reconnect");
    throw new SyncError("refresh", res.status);
  }
  return data;
}

async function getValidToken(deps: Deps, userId: string): Promise<string> {
  const supabase = deps.admin();
  const { data: tokenRow, error } = await supabase
    .from("google_calendar_tokens")
    .select("access_token, refresh_token, expires_at")
    .eq("user_id", userId)
    .single();

  if (error || !tokenRow) throw new SyncError("token", 404, "reconnect");

  const now = new Date();
  const expiresAt = new Date(tokenRow.expires_at);

  // Refresh if expires within 5 minutes
  if (expiresAt.getTime() - now.getTime() < 5 * 60 * 1000) {
    if (!tokenRow.refresh_token) throw new SyncError("token", 400, "reconnect");

    const refreshed = await refreshAccessToken(deps, tokenRow.refresh_token);
    // Google always sends expires_in today; a missing one must not throw a RangeError.
    const expiresIn = Number(refreshed.expires_in) || 3600;
    const newExpiresAt = new Date(Date.now() + expiresIn * 1000).toISOString();

    await supabase
      .from("google_calendar_tokens")
      .update({ access_token: refreshed.access_token, expires_at: newExpiresAt })
      .eq("user_id", userId);

    return refreshed.access_token;
  }

  return tokenRow.access_token;
}

/** Typed, payload-free failure for a non-OK Google response. */
function googleFailure(action: string, status: number): SyncError {
  return new SyncError(action, status, mapGoogleStatus(status));
}

export async function handle(req: Request, deps: Deps): Promise<Response> {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  let action = "unknown";
  try {
    const auth = await deps.authenticate(req);
    if (auth instanceof Response) return auth;
    const userId = auth.userId;

    // Service role for token operations
    const adminSupabase = deps.admin();

    const body = await req.json();
    if (typeof body?.action === "string") action = body.action.replace(/[^\w-]/g, "").slice(0, 32);
    const { date, event, calendarId: requestedCalendarId, eventId } = body;

    // Disconnect needs no Google token: a revoked grant must still be removable.
    if (action === "disconnect") {
      await adminSupabase
        .from("google_calendar_tokens")
        .delete()
        .eq("user_id", userId);

      return jsonResponse({ success: true });
    }

    const accessToken = await getValidToken(deps, userId);

    const calendarSegment = encodeId(requestedCalendarId || "primary");
    if (!calendarSegment) return jsonResponse({ error: "Invalid calendarId" }, 400);
    const baseUrl = `https://www.googleapis.com/calendar/v3/calendars/${calendarSegment}`;
    const headers = {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    };

    if (action === "listCalendars") {
      const res = await deps.fetch("https://www.googleapis.com/calendar/v3/users/me/calendarList", { headers });
      if (!res.ok) throw googleFailure(action, res.status);
      const data = await res.json();

      const calendars = (data.items || []).map((c: any) => ({
        id: c.id,
        summary: c.summary,
        primary: !!c.primary,
        accessRole: c.accessRole,
        backgroundColor: c.backgroundColor,
        selected: c.selected,
      }));

      return jsonResponse({ calendars });
    }

    if (action === "list") {
      // Prefer client-supplied local-day bounds (so evening events for users
      // away from UTC land on the right day). Fall back to UTC day bounds when
      // missing, unparseable, inverted, or spanning more than 48h.
      let timeMin = `${date}T00:00:00Z`;
      let timeMax = `${date}T23:59:59Z`;
      if (typeof body.timeMin === "string" && typeof body.timeMax === "string") {
        const minMs = Date.parse(body.timeMin);
        const maxMs = Date.parse(body.timeMax);
        if (
          Number.isFinite(minMs) &&
          Number.isFinite(maxMs) &&
          maxMs > minMs &&
          maxMs - minMs <= 48 * 60 * 60 * 1000
        ) {
          timeMin = new Date(minMs).toISOString();
          timeMax = new Date(maxMs).toISOString();
        }
      }
      const params = new URLSearchParams({
        timeMin,
        timeMax,
        singleEvents: "true",
        orderBy: "startTime",
      });

      const res = await deps.fetch(`${baseUrl}/events?${params}`, { headers });
      if (!res.ok) throw googleFailure(action, res.status);
      const data = await res.json();

      const events = (data.items || []).map((e: any) => ({
        id: e.id,
        title: e.summary || "(No title)",
        start: e.start?.dateTime || e.start?.date,
        end: e.end?.dateTime || e.end?.date,
        allDay: !!e.start?.date,
        description: e.description,
        location: e.location,
        htmlLink: e.htmlLink,
        etag: e.etag,
        updated: e.updated,
        recurringEventId: e.recurringEventId,
        hasAttendees: Array.isArray(e.attendees) && e.attendees.length > 0,
        organizerSelf: !!e.organizer?.self,
      }));

      return jsonResponse({ events });
    }

    if (action === "create") {
      const clean = sanitizeCreate(event);
      if (!clean) return jsonResponse({ error: "Invalid event" }, 400);
      const res = await deps.fetch(`${baseUrl}/events`, {
        method: "POST",
        headers,
        body: JSON.stringify(clean),
      });
      if (!res.ok) throw googleFailure(action, res.status);
      const data = await res.json();

      return jsonResponse({ event: data });
    }

    if (action === "update") {
      const idSegment = encodeId(eventId);
      const etag = typeof body.etag === "string" && body.etag.length > 0 && body.etag.length <= 256 ? body.etag : null;
      const patch = sanitizePatch(body.patch);
      if (!idSegment || !etag || !patch) return jsonResponse({ error: "Invalid update" }, 400);

      const res = await deps.fetch(`${baseUrl}/events/${idSegment}`, {
        method: "PATCH",
        headers: { ...headers, "If-Match": etag },
        body: JSON.stringify(patch),
      });
      if (!res.ok) {
        const kind = mapGoogleStatus(res.status);
        if (kind === "conflict") return jsonResponse({ conflict: true });
        if (kind === "gone") return jsonResponse({ gone: true });
        throw googleFailure(action, res.status);
      }
      const data = await res.json();
      return jsonResponse({ event: { id: data.id, etag: data.etag, updated: data.updated } });
    }

    if (action === "delete") {
      const idSegment = encodeId(eventId);
      if (!idSegment) return jsonResponse({ error: "Invalid eventId" }, 400);
      const res = await deps.fetch(`${baseUrl}/events/${idSegment}`, {
        method: "DELETE",
        headers,
      });
      // Already deleted upstream counts as success for the caller.
      if (!res.ok && mapGoogleStatus(res.status) !== "gone") throw googleFailure(action, res.status);

      return jsonResponse({ success: true });
    }

    return jsonResponse({ error: "Unknown action" }, 400);
  } catch (error) {
    if (error instanceof SyncError) {
      deps.log(`google-calendar-sync ${error.action} status=${error.status}`);
      if (error.kind === "reconnect") return jsonResponse({ error: "reconnect" }, 401);
      return jsonResponse({ error: `${error.action} failed`, status: error.status }, 502);
    }
    deps.log(`google-calendar-sync ${action} unexpected error`);
    return jsonResponse({ error: "Internal error" }, 500);
  }
}
