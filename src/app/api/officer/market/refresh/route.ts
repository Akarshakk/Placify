import { getCollegeContext, ok, withHandler } from "@/lib/api";
import { auditUser } from "@/lib/audit";
import { fetchAdzunaDemand } from "@/lib/connectors/adzuna";
import { skillIdMap } from "@/lib/skills";
import { createAdminClient } from "@/lib/supabase/admin";

/** Pull this month's Adzuna demand into market_trends (source 'adzuna'). 503 when Adzuna keys aren't set. */
export const POST = withHandler(async () => {
  const ctx = await getCollegeContext("officer", "college_admin");
  const r = await fetchAdzunaDemand();
  const ids = await skillIdMap();
  const rows = r.rows.filter((x) => ids.has(x.slug)).map((x) => ({ skill_id: ids.get(x.slug)!, month: x.month, demand_pct: x.demand_pct, source: "adzuna" }));
  const { error } = await createAdminClient().from("market_trends").upsert(rows, { onConflict: "skill_id,month,source" });
  if (error) throw new Error(`market_trends: ${error.message}`);
  await auditUser(ctx, "market_refreshed", "market_trends", null, { source: "adzuna", postings: r.postings, skills: rows.length });
  return ok({ month: r.month, postings: r.postings, skills: rows.length });
});
