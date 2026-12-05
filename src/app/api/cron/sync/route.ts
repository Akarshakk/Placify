import { AppError, ok, withHandler } from "@/lib/api";
import { requireCron } from "@/lib/cron";
import { SYNCABLE, syncSource } from "@/lib/connectors/sync";
import { createAdminClient } from "@/lib/supabase/admin";

/** Re-sync up to 25 consented sources not synced in the last 24h (oldest first). Auth: Authorization: Bearer $CRON_SECRET (Vercel Cron) or x-cron-secret. */
export const POST = withHandler(async (req: Request) => {
  requireCron(req);
  const cutoff = new Date(Date.now() - 24 * 3600_000).toISOString();
  const { data, error } = await createAdminClient().from("sources").select("student_id, type")
    .eq("consent_on", true).in("type", SYNCABLE).or(`last_synced.is.null,last_synced.lt.${cutoff}`)
    .order("last_synced", { ascending: true, nullsFirst: true }).limit(25);
  if (error) throw new AppError(500, error.message);
  const results = [];
  for (const s of data) {
    try {
      const r = await syncSource(s.student_id, s.type, { actorId: null, actorType: "system" });
      results.push({ studentId: s.student_id, ...r });
    } catch (e) {
      results.push({ studentId: s.student_id, source: s.type, error: e instanceof Error ? e.message : String(e) });
    }
  }
  return ok({ attempted: results.length, failed: results.filter((r) => "error" in r).length, results });
});

/** Vercel Cron calls GET. */
export const GET = POST;
