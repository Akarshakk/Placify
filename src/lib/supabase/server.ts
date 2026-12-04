import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { cookies, headers } from "next/headers";
import { env } from "@/lib/env";
import { resilientFetch } from "@/lib/supabase/fetch";

/** The `Authorization: Bearer <access_token>` token on this request, if any (scripts, mobile, API clients). */
export async function getBearerToken(): Promise<string | undefined> {
  const value = (await headers()).get("authorization");
  return value?.match(/^Bearer\s+(.+)$/i)?.[1];
}

/**
 * Acts as the logged-in user; every query is subject to RLS.
 * Uses the bearer token when present, otherwise the session cookies.
 */
export async function createUserClient(): Promise<SupabaseClient> {
  const token = await getBearerToken();
  if (token) {
    return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: `Bearer ${token}` }, fetch: resilientFetch },
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }
  const cookieStore = await cookies();
  return createServerClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    global: { fetch: resilientFetch },
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (toSet) => {
        try {
          toSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Read-only cookie context (e.g. a Server Component); proxy.ts refreshes the session instead.
        }
      },
    },
  });
}
