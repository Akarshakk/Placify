// Student data sources: consent on/off, deletion, and linking OAuth identities (GitHub, LinkedIn) as sources.
// Writes use the service role (students can't touch owner_verified/evidence under RLS) and are always
// scoped to the student's own id + college.
import { randomBytes } from "node:crypto";
import type { User, UserIdentity } from "@supabase/supabase-js";
import type { AuthContext } from "@/lib/api";
import { audit, auditUser } from "@/lib/audit";
import { fetchCodeforces } from "@/lib/connectors/codeforces";
import { fetchLeetcode } from "@/lib/connectors/leetcode";
import { env } from "@/lib/env";
import { recomputeStudentSkills } from "@/lib/skills";
import { createAdminClient } from "@/lib/supabase/admin";

export const SOURCE_TYPES = ["github", "leetcode", "codeforces", "credly", "coursera", "linkedin", "resume", "manual"] as const;
export type SourceType = (typeof SOURCE_TYPES)[number];
export type Source = {
  id: string; college_id: string; student_id: string; type: SourceType; handle: string | null; consent_on: boolean;
  owner_verified: boolean; last_synced: string | null; consent_granted_at: string | null; revoked_at: string | null;
};
type StudentCtx = AuthContext & { collegeId: string };

/** OAuth provider behind a source type, for those that are linked identities. */
const PROVIDER: Partial<Record<SourceType, string>> = { github: "github", linkedin: "linkedin_oidc" };

export async function getOwnSource(ctx: StudentCtx, type: SourceType): Promise<Source | null> {
  const { data, error } = await ctx.db.from("sources").select("*").eq("student_id", ctx.userId).eq("type", type).maybeSingle<Source>();
  if (error) throw new Error(`sources: ${error.message}`);
  return data;
}

/**
 * Consent OFF: stop using the source, delete the evidence it produced, and recompute the student's skills
 * (a skill left without proof goes back to 'claimed'; history rows carry reason 'consent revoked'). Audited.
 */
export async function revokeSource(ctx: StudentCtx, source: Source) {
  const db = createAdminClient();
  const now = new Date().toISOString();

  const { error: offErr } = await db.from("sources").update({ consent_on: false, revoked_at: now })
    .eq("id", source.id).eq("student_id", ctx.userId).eq("college_id", ctx.collegeId);
  if (offErr) throw new Error(`revoke source: ${offErr.message}`);

  const { data: ev, error: evErr } = await db.from("evidence").delete()
    .eq("source_id", source.id).eq("student_id", ctx.userId).eq("college_id", ctx.collegeId).select("id, meta");
  if (evErr) throw new Error(`revoke evidence: ${evErr.message}`);
  const paths = (ev ?? []).map((e) => (e.meta as { storagePath?: string } | null)?.storagePath).filter((p): p is string => !!p);
  if (paths.length) await db.storage.from("evidence").remove(paths); // uploaded files of a revoked 'manual' source

  const recomputed = await recomputeStudentSkills(ctx.userId, { reason: "consent revoked", actorId: ctx.userId });
  const result = { source: source.type, evidenceDeleted: ev?.length ?? 0, skillsChanged: recomputed.changed, skills: recomputed };
  await auditUser(ctx, "consent_revoked", "sources", source.id, result);
  return result;
}

/** Consent ON. Ingestion of the source happens in Phase 5. */
export async function grantSource(ctx: StudentCtx, source: Source) {
  const { error } = await createAdminClient().from("sources")
    .update({ consent_on: true, consent_granted_at: new Date().toISOString(), revoked_at: null })
    .eq("id", source.id).eq("student_id", ctx.userId);
  if (error) throw new Error(`grant source: ${error.message}`);
  await auditUser(ctx, "consent_granted", "sources", source.id, { source: source.type });
  return { source: source.type, consentOn: true };
}

/** Revoke, delete the source row, and unlink the matching OAuth identity (GitHub/LinkedIn). */
export async function deleteSource(ctx: StudentCtx, source: Source) {
  const revoked = await revokeSource(ctx, source);
  const { error } = await createAdminClient().from("sources").delete().eq("id", source.id).eq("student_id", ctx.userId);
  if (error) throw new Error(`delete source: ${error.message}`);

  let identityUnlinked: boolean | null = null;
  let unlinkError: string | undefined;
  const provider = PROVIDER[source.type];
  const identity = provider ? ctx.user.identities?.find((i) => i.provider === provider) : undefined;
  if (identity) {
    // auth.unlinkIdentity() needs a stored session; call the same Auth endpoint with the user's own token.
    const res = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/user/identities/${identity.identity_id}`, {
      method: "DELETE",
      headers: { apikey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY, Authorization: `Bearer ${ctx.accessToken}` },
    });
    identityUnlinked = res.ok;
    if (!res.ok) unlinkError = `${res.status} ${(await res.text()).slice(0, 200)}`; // e.g. it's the user's only identity
  }
  await auditUser(ctx, "source_deleted", "sources", source.id, { source: source.type, identityUnlinked, unlinkError });
  return { ...revoked, sourceDeleted: true, identityUnlinked, unlinkError };
}

const handleFor = (i: UserIdentity): string | null => {
  const d = (i.identity_data ?? {}) as Record<string, unknown>;
  const pick = (...keys: string[]) => keys.map((k) => d[k]).find((v): v is string => typeof v === "string" && v.length > 0) ?? null;
  return i.provider === "github" ? pick("user_name", "preferred_username") : pick("email", "name");
};

/**
 * Mirror linked OAuth identities into sources (owner_verified: the student proved ownership by signing in).
 * A source the student revoked is NOT re-enabled unless the identity was linked after the revocation,
 * so re-running sync (every OAuth callback does) can't silently undo a revocation.
 */
export async function syncIdentities(user: User) {
  const meta = user.app_metadata ?? {};
  if (meta.role !== "student" || typeof meta.college_id !== "string") return { linked: [] as unknown[], skipped: "not a student" };
  const collegeId = meta.college_id;
  const db = createAdminClient();
  const linked: { type: SourceType; handle: string | null; action: string }[] = [];

  for (const [type, provider] of Object.entries(PROVIDER) as [SourceType, string][]) {
    const identity = user.identities?.find((i) => i.provider === provider);
    if (!identity) continue;
    const handle = handleFor(identity);
    const { data: existing, error } = await db.from("sources").select("*").eq("student_id", user.id).eq("type", type).maybeSingle<Source>();
    if (error) throw new Error(`sync sources: ${error.message}`);
    const now = new Date().toISOString();

    let action: string;
    if (!existing) {
      const { error: insErr } = await db.from("sources").insert({ college_id: collegeId, student_id: user.id, type, handle, consent_on: true,
        owner_verified: true, consent_granted_at: now });
      if (insErr) throw new Error(`sync sources: ${insErr.message}`);
      action = "created";
    } else if (!existing.consent_on && !(existing.revoked_at && identity.created_at && identity.created_at > existing.revoked_at)) {
      action = "kept_revoked";
    } else if (!existing.consent_on || existing.handle !== handle || !existing.owner_verified) {
      const { error: updErr } = await db.from("sources").update({ handle, owner_verified: true, consent_on: true, revoked_at: null,
        ...(existing.consent_on ? {} : { consent_granted_at: now }) }).eq("id", existing.id);
      if (updErr) throw new Error(`sync sources: ${updErr.message}`);
      action = existing.consent_on ? "updated" : "re_enabled";
    } else action = "unchanged";

    if (action !== "unchanged" && action !== "kept_revoked") {
      await audit({ collegeId, actorId: user.id, actorType: "user", action: "identity_linked", entity: "sources", entityId: `${user.id}:${type}`,
        payload: { provider, handle, action } });
    }
    linked.push({ type, handle, action });
  }
  return { linked };
}

// ── Ownership (bio-code) for LeetCode / Codeforces ─────────────────────
export const BIO_CODE_TYPES = ["leetcode", "codeforces"] as const;
export type BioCodeType = (typeof BIO_CODE_TYPES)[number];

const newCode = () => "QSR-" + Array.from(randomBytes(4), (b) => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b % 32]).join("");

const INSTRUCTIONS: Record<BioCodeType, (code: string) => string> = {
  leetcode: (c) => `Add ${c} to your LeetCode profile 'Summary/About me' (leetcode.com/profile → Edit Profile), save, then press Verify.`,
  codeforces: (c) => `Add ${c} to your Codeforces 'Organization' or first name field (Settings → Social), save, then press Verify.`,
};

/** Start (or restart) an ownership claim: a fresh code, owner_verified false until verified. */
export async function claimHandle(ctx: StudentCtx, type: BioCodeType, handle: string) {
  const current = await getOwnSource(ctx, type);
  if (current?.owner_verified && current.consent_on && current.handle?.toLowerCase() === handle.toLowerCase()) {
    return { type, handle, code: null, alreadyVerified: true, instructions: `${handle} is already verified as yours.` };
  }
  const code = newCode();
  const { data, error } = await createAdminClient().from("sources").upsert({ college_id: ctx.collegeId, student_id: ctx.userId, type, handle,
    owner_verified: false, ownership_code: code, consent_on: true, consent_granted_at: new Date().toISOString(), revoked_at: null },
  { onConflict: "student_id,type" }).select("id").single();
  if (error) throw new Error(`claim: ${error.message}`);
  await auditUser(ctx, "ownership_claimed", "sources", data.id, { type, handle });
  return { type, handle, code, instructions: INSTRUCTIONS[type](code) };
}

/** Fetch the live profile (no cache) and look for the code. Returns found=false with what was seen. */
export async function verifyHandle(ctx: StudentCtx, type: BioCodeType) {
  const source = await getOwnSource(ctx, type);
  if (!source?.handle) return { verified: false as const, reason: `No ${type} handle claimed yet` };
  const { data: row } = await createAdminClient().from("sources").select("ownership_code").eq("id", source.id).single();
  const code = row?.ownership_code as string | null;
  if (source.owner_verified) return { verified: true as const, already: true, handle: source.handle };
  if (!code) return { verified: false as const, reason: "No ownership code issued; claim the handle first" };

  let fields: Record<string, string>;
  if (type === "leetcode") {
    fields = { aboutMe: (await fetchLeetcode(source.handle, { fresh: true })).aboutMe };
  } else {
    fields = (await fetchCodeforces(source.handle, { fresh: true })).profileFields;
  }
  const found = Object.values(fields).some((v) => v.toUpperCase().includes(code));
  if (!found) return { verified: false as const, reason: `Code ${code} not found on ${type} profile ${source.handle}`, found: fields };

  const { error } = await createAdminClient().from("sources").update({ owner_verified: true }).eq("id", source.id);
  if (error) throw new Error(`verify: ${error.message}`);
  // Evidence already ingested from this source now counts as owner-verified.
  const { data: ev } = await createAdminClient().from("evidence").select("id, meta").eq("source_id", source.id);
  for (const e of ev ?? []) {
    await createAdminClient().from("evidence").update({ meta: { ...(e.meta ?? {}), owner_verified: true } }).eq("id", e.id);
  }
  await auditUser(ctx, "ownership_verified", "sources", source.id, { type, handle: source.handle });
  const skills = ev?.length ? await recomputeStudentSkills(ctx.userId, { actorId: ctx.userId }) : null;
  return { verified: true as const, handle: source.handle, skills };
}
