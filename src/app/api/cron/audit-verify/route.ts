import { AppError, ok, withHandler } from "@/lib/api";
import { audit } from "@/lib/audit";
import { requireCron } from "@/lib/cron";
import { collegeOfficerIds, notify } from "@/lib/notify";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Re-verify every college's audit hash chain (and the system chain). A broken chain alerts that college's officers once
 * per broken row (re-runs don't re-alert). Read-only otherwise. Auth: Bearer $CRON_SECRET or x-cron-secret.
 */
export const POST = withHandler(async (req: Request) => {
  requireCron(req);
  const db = createAdminClient();
  const { data: colleges, error } = await db.from("colleges").select("id, code");
  if (error) throw new AppError(500, error.message);
  const results = [];
  for (const c of [...colleges, { id: null, code: "system" }]) {
    const { data: v, error: e } = await db.rpc("verify_audit_chain", { p_college: c.id as string }).single<{ ok: boolean; total: number; first_broken_id: number | null }>();
    if (e) throw new AppError(500, e.message);
    results.push({ college: c.code, ...v });
    if (!v.ok && c.id) {
      const title = `Audit chain broken at entry #${v.first_broken_id}`;
      const { data: seen } = await db.from("notifications").select("id").eq("college_id", c.id).eq("title", title).limit(1);
      if (!seen?.length) {
        await notify(await collegeOfficerIds(c.id), { title, body: "An audit log entry no longer matches its hash. Check /audit/verify and escalate.", link: "/audit" });
        await audit({ collegeId: c.id, actorId: null, actorType: "system", action: "audit_chain_broken", entity: "audit_log", entityId: String(v.first_broken_id), payload: { total: v.total } });
      }
    }
  }
  return ok({ ok: results.every((r) => r.ok), results });
});

/** Vercel Cron calls GET. */
export const GET = POST;
