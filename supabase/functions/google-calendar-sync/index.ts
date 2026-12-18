import { createClient } from "npm:@supabase/supabase-js@2.111.0";
import { requireUser } from "../_shared/auth.ts";
import { handle, type Deps } from "./handler.ts";

const deps: Deps = {
  authenticate: async (req) => {
    const auth = await requireUser(req);
    return auth instanceof Response ? auth : { userId: auth.user.id };
  },
  admin: () =>
    createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!),
  fetch: (input, init) => fetch(input, init),
  env: (name) => Deno.env.get(name),
  log: (message) => console.error(message),
};

Deno.serve((req) => handle(req, deps));
