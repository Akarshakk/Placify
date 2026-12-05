import { ok, withHandler, type AuthContext } from "@/lib/api";
import { audit } from "@/lib/audit";
import { fetchAdzunaDemand } from "@/lib/connectors/adzuna";
import { requireCron } from "@/lib/cron";
import { integrations } from "@/lib/env";
import { marketScan } from "@/lib/market";
import { finalBatch } from "@/lib/reports";
import { skillIdMap } from "@/lib/skills";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Daily market pass: refresh this month's Adzuna demand (if keys are set; upsert, so re-runs change nothing), then scan
 * every college's final-year batch. Skill-gap alerts (e.g. Docker) go to officers at most once per skill per 7 days,
 * so the job is idempotent. Auth: Authorization: Bearer $CRON_SECRET (Vercel Cron) or x-cron-secret.
 */
export const POST = withHandler(async (req: Request) => {
  requireCron(req);
  const admin = createAdminClient();
  let adzuna: { month: string; skills: number } | { skipped: string } = { skipped: "ADZUNA_APP_ID / ADZUNA_APP_KEY not set" };
  if (integrations.adzuna) {
    const r = await fetchAdzunaDemand();
    const ids = await skillIdMap();
    const rows = r.rows.filter((x) => ids.has(x.slug)).map((x) => ({ skill_id: ids.get(x.slug)!, month: x.month, demand_pct: x.demand_pct, source: "adzuna" }));
    const { error } = await admin.from("market_trends").upsert(rows, { onConflict: "skill_id,month,source" });
    if (error) throw new Error(`market_trends: ${error.message}`);
    adzuna = { month: r.month, skills: rows.length };
  }
  const { data: colleges } = await admin.from("colleges").select("id, code");
  const batch = finalBatch();
  const results = [];
  for (const c of colleges ?? []) {
    // Service-role context for one college: marketScan filters every read by ctx.collegeId.
    const ctx = { db: admin, userId: "cron", role: "officer", collegeId: c.id, universityId: null, profile: { dept: null } } as unknown as AuthContext & { collegeId: string };
    try {
      const r = await marketScan(ctx, batch);
      results.push({ college: c.code, alerts: r.alerts, notified: r.notified });
    } catch (e) {
      results.push({ college: c.code, skipped: e instanceof Error ? e.message : String(e) });
    }
  }
  await audit({ collegeId: null, actorId: null, actorType: "system", action: "cron_market", entity: "market_trends", entityId: null, payload: { adzuna, batch, results } });
  return ok({ adzuna, batch, results });
});

/** Vercel Cron calls GET. */
export const GET = POST;
