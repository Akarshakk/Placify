import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";
import { resilientFetch } from "@/lib/supabase/fetch";

if (typeof window !== "undefined") {
  throw new Error("supabase/admin.ts is server-only: never import it in browser code.");
}

let client: SupabaseClient | undefined;

/** Service-role client: BYPASSES RLS. Use only in server agents/scripts. */
export function createAdminClient(): SupabaseClient {
  client ??= createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: resilientFetch },
  });
  return client;
}
