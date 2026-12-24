// "About today" → one caption per photo moment. Request handling lives in handler.ts.
// Auth: the same Bearer + supabase.auth.getUser() check as smart-input; the
// rate-limit key is the user id from that verified token, never from the body.
import { createClient } from "npm:@supabase/supabase-js@2.111.0";
import { createSplitLimiter, handleDaySplit, corsHeaders, SPLIT_TOOL } from "./handler.ts";

// One per isolate: best-effort, see handler.ts.
const limiter = createSplitLimiter();

Deno.serve(async (req) => {
  try {
    return await handleDaySplit(req, {
      authorize: async (authHeader) => {
        const supabase = createClient(
          Deno.env.get("SUPABASE_URL")!,
          Deno.env.get("SUPABASE_ANON_KEY")!,
          { global: { headers: { Authorization: authHeader } } },
        );
        const { data: userData, error: userError } = await supabase.auth.getUser();
        return !userError && userData?.user ? userData.user.id : null;
      },
      limiter,
      complete: (messages) => {
        const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
        if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY is not configured");
        return fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
          method: "POST",
          headers: { Authorization: `Bearer ${LOVABLE_API_KEY}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            model: "google/gemini-3-flash-preview",
            messages,
            tools: [SPLIT_TOOL],
            tool_choice: { type: "function", function: { name: "assign_captions" } },
          }),
        });
      },
      log: (m) => console.error(m),
    });
  } catch (e) {
    console.error("day-split error:", e);
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
