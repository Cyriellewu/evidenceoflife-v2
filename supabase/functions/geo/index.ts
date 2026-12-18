// Nominatim proxy (search + reverse). Request handling lives in handler.ts.
import { createClient } from "npm:@supabase/supabase-js@2.111.0";
import {
  corsHeaders,
  createUpstreamGate,
  handleGeo,
  MIN_UPSTREAM_INTERVAL_MS,
  type AdminLike,
  type GeoDeps,
} from "./handler.ts";

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const now = () => Date.now();

// Module scope: shared by every request this instance serves.
const gate = createUpstreamGate(MIN_UPSTREAM_INTERVAL_MS, now, sleep);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    // Authenticate user
    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: authHeader } } }
    );

    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError || !userData?.user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const body = await req.json().catch(() => null);

    const deps: GeoDeps = {
      fetch: (input, init) => fetch(input, init),
      sleep,
      now,
      log: (message) => console.warn(message),
      gate,
      admin: () =>
        createClient(
          Deno.env.get('SUPABASE_URL')!,
          Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
        ) as unknown as AdminLike,
    };

    return await handleGeo(body, userData.user.id, deps);
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Unknown error';
    return Response.json({ error: message }, { status: 500, headers: { ...corsHeaders } });
  }
});
