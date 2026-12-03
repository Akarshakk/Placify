// OAuth landing (sign-in and linkIdentity): exchange ?code for a session, mirror identities into sources, redirect.
import { NextResponse, type NextRequest } from "next/server";
import { audit } from "@/lib/audit";
import { syncIdentities } from "@/lib/sources";
import { createUserClient } from "@/lib/supabase/server";

/** Only same-origin relative paths: blocks open redirects like ?next=//evil.example. */
const safeNext = (next: string | null) => (next && /^\/(?![/\\])/.test(next) ? next : "/dev");

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const next = safeNext(url.searchParams.get("next"));
  const back = (params: Record<string, string>) => {
    const target = new URL(next, url.origin);
    Object.entries(params).forEach(([k, v]) => target.searchParams.set(k, v));
    return NextResponse.redirect(target);
  };

  const providerError = url.searchParams.get("error_description") ?? url.searchParams.get("error");
  if (providerError) return back({ error: providerError });
  const code = url.searchParams.get("code");
  if (!code) return back({ error: "missing_code" });

  const supabase = await createUserClient(); // cookie-based: the new session is written to the response
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.user) return back({ error: error?.message ?? "exchange_failed" });

  try {
    const sync = await syncIdentities(data.user);
    const meta = data.user.app_metadata ?? {};
    await audit({
      collegeId: typeof meta.college_id === "string" ? meta.college_id : null,
      actorId: data.user.id, actorType: "user", action: "oauth_login", entity: "auth", entityId: data.user.id,
      payload: { providers: data.user.identities?.map((i) => i.provider), sync },
    });
  } catch (e) {
    console.error("[auth/callback] identity sync failed", e);
    return back({ error: "identity_sync_failed" });
  }
  return back({});
}
