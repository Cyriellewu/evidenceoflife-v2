// eol-mcp: a stateless MCP (Model Context Protocol) server over Streamable
// HTTP, so Claude can read and write one person's Evidence of Life data.
//
//   Authorization: Bearer eolm_...   (the only accepted credential)
//
// Plain JSON-RPC 2.0 request/response (no SSE, no sessions). Keys are SHA-256
// hashed in public.widget_tokens; the eolm_ prefix is part of the hashed
// string, so a widget key (eolw_...) can never match. Every query is scoped to
// the key owner's user_id by the tool handlers; see tools.ts.

import { hashToken } from "../widget-api/logic.ts";
import { bearerToken } from "./logic.ts";
import { type Db, TOOLS, type ToolResult } from "./tools.ts";

export const SERVER_INFO = { name: "eol-mcp", version: "1.0.0" };
export const SUPPORTED_PROTOCOLS = ["2025-06-18", "2025-03-26", "2024-11-05"];
export const MAX_BODY_BYTES = 32 * 1024;
export const ALLOWED_ORIGINS = ["https://claude.ai", "https://claude.com"];
export const RATE_LIMIT_PER_MIN = 60;
const LAST_USED_REFRESH_MS = 60 * 60 * 1000;

const INSTRUCTIONS =
  "Tools for the person's Evidence of Life day. Call list_today first to get task ids. " +
  "Use log_done for time already spent ('I did X for 2 hours'), start_timer/stop_timer for live timing, " +
  "add_todos for planning (pass planned_start with a UTC offset when the slot is known), and log_moment only for notes. " +
  "All times are ISO 8601 with a UTC offset. Keep replies short; they may be spoken aloud.";

export interface Deps {
  /** raw eolm_ key -> owner user id, or null (unknown, revoked, expired) */
  lookupToken: (raw: string) => Promise<string | null>;
  db: Db;
  now: () => number;
  defaultTz?: string;
}

// ---------------------------------------------------------------- limiter
// Best-effort and per-isolate: it bounds cost, it is not a security control.
const hits = new Map<string, { start: number; n: number }>();
function rateLimited(key: string, now: number): boolean {
  const h = hits.get(key);
  if (!h || now - h.start >= 60_000) {
    if (hits.size > 500) for (const [k, v] of hits) if (now - v.start >= 60_000) hits.delete(k);
    hits.set(key, { start: now, n: 1 });
    return false;
  }
  h.n += 1;
  return h.n > RATE_LIMIT_PER_MIN;
}
export function _resetRateLimit() {
  hits.clear();
}

// ---------------------------------------------------------------- http helpers
function corsFor(req: Request): Record<string, string> {
  const origin = req.headers.get("Origin");
  if (!origin || !ALLOWED_ORIGINS.includes(origin)) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "authorization, content-type, mcp-protocol-version, mcp-session-id",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

function send(req: Request, body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: { ...corsFor(req), ...(body === null ? {} : { "Content-Type": "application/json" }), ...extra },
  });
}

const rpcError = (id: unknown, code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

const unauthorized = (req: Request) =>
  send(req, { error: "Unauthorized" }, 401, { "WWW-Authenticate": 'Bearer realm="eol-mcp"' });

/** Read the body as a stream and stop at the cap. null = too large. */
async function readCapped(req: Request): Promise<string | null> {
  const declared = Number(req.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return null;
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    all.set(c, off);
    off += c.byteLength;
  }
  return new TextDecoder().decode(all);
}

// ---------------------------------------------------------------- handler
export async function handle(req: Request, deps: Deps): Promise<Response> {
  const origin = req.headers.get("Origin");
  if (origin && !ALLOWED_ORIGINS.includes(origin)) return send(req, { error: "Forbidden" }, 403);
  if (req.method === "OPTIONS") return send(req, null, 204);

  // Authenticate before reading the body or touching the DB.
  const raw = bearerToken(req.headers.get("Authorization"));
  if (!raw) return unauthorized(req);
  const owner = await deps.lookupToken(raw);
  if (!owner) return unauthorized(req);

  if (req.method !== "POST") return send(req, { error: "Method not allowed" }, 405, { Allow: "POST, OPTIONS" });

  const now = deps.now();
  const tokenTag = (await hashToken(raw)).slice(0, 8);
  if (rateLimited(tokenTag, now)) return send(req, rpcError(null, -32000, "Rate limit exceeded"), 429, { "Retry-After": "30" });

  const text = await readCapped(req);
  if (text === null) return send(req, rpcError(null, -32600, "Request too large"), 413);
  let msg: unknown;
  try {
    msg = JSON.parse(text);
  } catch {
    return send(req, rpcError(null, -32700, "Parse error"), 400);
  }
  if (!msg || typeof msg !== "object" || Array.isArray(msg) || (msg as Record<string, unknown>).jsonrpc !== "2.0") {
    return send(req, rpcError(null, -32600, "Invalid Request"), 400);
  }
  const m = msg as { id?: unknown; method?: unknown; params?: Record<string, unknown> };
  const hasId = m.id !== undefined && m.id !== null;
  if (typeof m.method !== "string") {
    // A response or malformed message from the client: nothing to do.
    return hasId ? send(req, rpcError(m.id, -32600, "Invalid Request"), 400) : send(req, null, 202);
  }
  const ok = (result: unknown) => send(req, { jsonrpc: "2.0", id: m.id, result });

  try {
    if (m.method.startsWith("notifications/")) return send(req, null, 202);
    switch (m.method) {
      case "initialize": {
        const asked = m.params?.protocolVersion;
        const version = typeof asked === "string" && SUPPORTED_PROTOCOLS.includes(asked) ? asked : SUPPORTED_PROTOCOLS[0];
        return ok({ protocolVersion: version, capabilities: { tools: { listChanged: false } }, serverInfo: SERVER_INFO, instructions: INSTRUCTIONS });
      }
      case "ping":
        return ok({});
      case "tools/list":
        return ok({ tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
      case "tools/call": {
        const name = m.params?.name;
        const tool = TOOLS.find((t) => t.name === name);
        if (!tool) return send(req, rpcError(m.id, -32602, "Unknown tool"));
        const args = m.params?.arguments ?? {};
        if (typeof args !== "object" || Array.isArray(args) || args === null) {
          return send(req, rpcError(m.id, -32602, "arguments must be an object"));
        }
        console.log(JSON.stringify({ m: "tools/call", tool: tool.name, t: tokenTag }));
        let out: ToolResult;
        try {
          out = await tool.handler(
            { db: deps.db, owner, nowMs: now, defaultTz: deps.defaultTz ?? "America/New_York" },
            args as Record<string, unknown>,
          );
        } catch (e) {
          console.error("eol-mcp tool error", tool.name, e instanceof Error ? e.name : "unknown");
          out = { text: "Something went wrong. Try again.", data: { error: "server_error" }, isError: true };
        }
        return ok({
          content: [{ type: "text", text: out.text }],
          structuredContent: out.data,
          ...(out.isError ? { isError: true } : {}),
        });
      }
      default:
        return send(req, rpcError(m.id, -32601, "Method not found"));
    }
  } catch (e) {
    console.error("eol-mcp error", e instanceof Error ? e.name : "unknown");
    return send(req, rpcError(m.id, -32603, "Internal error"), 500);
  }
}

// ---------------------------------------------------------------- token lookup
/**
 * Look a raw eolm_ key up by its hash. Tolerates a widget_tokens table that
 * has no `kind` / `expires_at` columns yet (falls back to a hash-only query);
 * once present, a non-mcp kind or an expired key is rejected.
 */
export function makeLookupToken(db: Db, now: () => number) {
  return async (raw: string): Promise<string | null> => {
    const hash = await hashToken(raw);
    let res = await db.from("widget_tokens").select("id,user_id,kind,expires_at,last_used_at").eq("token_hash", hash).maybeSingle();
    if (res.error) {
      res = await db.from("widget_tokens").select("id,user_id,last_used_at").eq("token_hash", hash).maybeSingle();
    }
    const row = res.data as
      | { id: string; user_id: string; kind?: string | null; expires_at?: string | null; last_used_at?: string | null }
      | null;
    if (res.error || !row) return null;
    if (row.kind != null && row.kind !== "mcp") return null;
    if (row.expires_at && new Date(row.expires_at).getTime() <= now()) return null;
    const last = row.last_used_at ? new Date(row.last_used_at).getTime() : 0;
    if (!(now() - last < LAST_USED_REFRESH_MS)) {
      await db.from("widget_tokens").update({ last_used_at: new Date(now()).toISOString() }).eq("id", row.id)
        .eq("user_id", row.user_id).select("id");
    }
    return row.user_id;
  };
}

if (import.meta.main) {
  const { createClient } = await import("npm:@supabase/supabase-js@2.111.0");
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("Server misconfigured");
  const db = createClient(url, key, { auth: { persistSession: false } });
  const now = () => Date.now();
  const deps: Deps = {
    lookupToken: makeLookupToken(db, now),
    db,
    now,
    defaultTz: Deno.env.get("EOL_DEFAULT_TZ") ?? "America/New_York",
  };
  Deno.serve((req) => handle(req, deps));
}
