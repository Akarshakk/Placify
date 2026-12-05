import { AppError, getCollegeContext, ok, withHandler } from "@/lib/api";
import { PUBLISHED, reasonTexts } from "@/lib/eligibility";
import { cached } from "@/lib/cache";
import { createAdminClient } from "@/lib/supabase/admin";

type Decision = { id: string; drive_id: string; rule_version: number; eligible: boolean; failed_clauses: unknown; inputs: Record<string, unknown> | null; created_at: string };

/**
 * Published and upcoming (scheduled) drives of my college with my latest eligibility decision (reasons in
 * plain words + rule version), my appeal on it, and my application stage. All reads via RLS.
 */
export const GET = withHandler(async () => {
  const ctx = await getCollegeContext("student");
  // Same list for every student of the college (drive RLS is college-wide), so it's cached 30 s per college.
  const drives = await cached(`${ctx.collegeId}:studentDrives`, 30_000, async () => {
    const { data, error } = await ctx.db.from("drives")
      .select("id, title, drive_date, status, rounds, active_rule_id, companies(id, name), jds(role, ctc_lpa)")
      .in("status", [...PUBLISHED, "scheduled"]).or(`drive_date.is.null,drive_date.gte.${new Date().toISOString()}`).order("drive_date");
    if (error) throw new AppError(500, "Could not load drives", error.message);
    return data;
  });
  const ids = drives.map((d) => d.id);
  const [{ data: decisions }, { data: apps }] = await Promise.all([
    ctx.db.from("eligibility_decisions").select("id, drive_id, rule_version, eligible, failed_clauses, inputs, created_at")
      .eq("student_id", ctx.userId).in("drive_id", ids).order("created_at", { ascending: false }).order("id").returns<Decision[]>(),
    ctx.db.from("applications").select("id, drive_id, stage, stage_history, created_at").eq("student_id", ctx.userId).in("drive_id", ids),
  ]);
  // Offers aren't readable by students under RLS; my own applications' offers via the service role.
  const appIds = (apps ?? []).map((a) => a.id);
  const decisionIds = (decisions ?? []).map((d) => d.id);
  const [{ data: offers }, { data: appeals }] = await Promise.all([
    appIds.length ? createAdminClient().from("offers").select("id, application_id, ctc_lpa, accepted, created_at").in("application_id", appIds) : { data: [] },
    decisionIds.length ? ctx.db.from("appeals").select("id, decision_id, status, comment, created_at, resolved_at").in("decision_id", decisionIds).order("created_at") : { data: [] },
  ]);
  // LATEST decision per drive (newest first; first one wins): an approved appeal's override decision supersedes the original.
  const latest = new Map<string, Decision>();
  for (const d of decisions ?? []) if (!latest.has(d.drive_id)) latest.set(d.drive_id, d);
  const driveOf = new Map((decisions ?? []).map((d) => [d.id, d.drive_id]));

  return ok(drives.map((d) => {
    const dec = latest.get(d.id);
    // Overrides come from an approved appeal (appeal_id, comment) or an approved exception proposal (approval_id, note).
    const override = dec?.inputs?.override as { appeal_id?: string; approval_id?: string; comment?: string | null; note?: string | null } | undefined;
    return {
      id: d.id, title: d.title, driveDate: d.drive_date, status: PUBLISHED.includes(d.status ?? "") ? "published" : d.status, rounds: d.rounds,
      company: d.companies, jd: d.jds,
      decision: dec ? {
        id: dec.id, eligible: dec.eligible, ruleVersion: dec.rule_version, decidedAt: dec.created_at,
        reasons: reasonTexts(dec.failed_clauses), viaOverride: !!override, overrideSource: override ? (override.appeal_id ? "appeal" : "exception") : null,
        overrideComment: override?.comment ?? override?.note ?? null,
        appeal: (appeals ?? []).filter((a) => driveOf.get(a.decision_id) === d.id).at(-1) ?? null, // newest appeal on this drive
      } : null,
      application: ((a) => a && { ...a, offer: offers?.find((o) => o.application_id === a.id) ?? null })(apps?.find((a) => a.drive_id === d.id)) ?? null,
    };
  }));
});
