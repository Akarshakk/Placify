// Data loaders for matching: upcoming drives' JDs, past hires per role, market trends.
import type { SupabaseClient } from "@supabase/supabase-js";
import { cached } from "@/lib/cache";
import { requirementFromJd, type Requirement } from "@/lib/engines/matching";
import { skillIdMap } from "@/lib/skills";
import { createAdminClient } from "@/lib/supabase/admin";

export type DriveJd = {
  driveId: string; title: string | null; driveDate: string | null; status: string | null; companyId: string; company: string;
  jdId: string; requirement: Requirement;
};
type DriveRow = { id: string; title: string | null; drive_date: string | null; status: string | null; company_id: string;
  companies: { name: string } | null; jds: { id: string; role: string | null; extracted: unknown } | null };
const DRIVE_SELECT = "id, title, drive_date, status, company_id, companies(name), jds(id, role, extracted)";

const toDriveJd = (d: DriveRow): DriveJd | null => d.jds && ({
  driveId: d.id, title: d.title, driveDate: d.drive_date, status: d.status, companyId: d.company_id, company: d.companies?.name ?? "",
  jdId: d.jds.id, requirement: requirementFromJd(d.jds),
});

/**
 * Open/scheduled drives in the future that have a JD (via the caller's RLS client: own college only).
 * Cached 30 s per college: students' drive RLS is college-wide, so every student of a college sees the same list.
 */
export function upcomingDriveJds(db: SupabaseClient, collegeId: string): Promise<DriveJd[]> {
  return cached(`${collegeId}:upcomingDriveJds`, 30_000, () => loadUpcoming(db));
}
async function loadUpcoming(db: SupabaseClient): Promise<DriveJd[]> {
  const { data, error } = await db.from("drives").select(DRIVE_SELECT).in("status", ["published", "open", "scheduled"])
    .gte("drive_date", new Date().toISOString()).order("drive_date").returns<DriveRow[]>();
  if (error) throw new Error(`drives: ${error.message}`);
  return data.map(toDriveJd).filter((d): d is DriveJd => !!d);
}

/**
 * Completed drives of a college with their offer counts. Aggregates only, so it runs with the service role
 * (students can't read other students' offers) and is always scoped to `collegeId`.
 */
export function pastHires(collegeId: string): Promise<(DriveJd & { hires: number })[]> {
  return cached(`${collegeId}:pastHires`, 60_000, () => loadPastHires(collegeId));
}
async function loadPastHires(collegeId: string): Promise<(DriveJd & { hires: number })[]> {
  const db = createAdminClient();
  const { data: drives, error } = await db.from("drives").select(DRIVE_SELECT).eq("college_id", collegeId).eq("status", "completed").returns<DriveRow[]>();
  if (error) throw new Error(`drives: ${error.message}`);
  const { data: offers, error: oErr } = await db.from("offers").select("applications!inner(drive_id)").eq("college_id", collegeId);
  if (oErr) throw new Error(`offers: ${oErr.message}`);
  const hires = new Map<string, number>();
  for (const o of offers as unknown as { applications: { drive_id: string } }[]) hires.set(o.applications.drive_id, (hires.get(o.applications.drive_id) ?? 0) + 1);
  return drives.map(toDriveJd).filter((d): d is DriveJd => !!d).map((d) => ({ ...d, hires: hires.get(d.driveId) ?? 0 }));
}

/** Monthly demand series per skill slug (global market_trends). */
export async function marketTrends(slugs: string[]): Promise<Map<string, { month: string; demand_pct: number }[]>> {
  const ids = await skillIdMap();
  const slugOf = new Map([...ids].map(([s, id]) => [id, s]));
  const wanted = slugs.map((s) => ids.get(s)).filter((x): x is string => !!x);
  const out = new Map<string, { month: string; demand_pct: number }[]>();
  if (!wanted.length) return out;
  const { data, error } = await createAdminClient().from("market_trends").select("skill_id, month, demand_pct").in("skill_id", wanted).order("month");
  if (error) throw new Error(`market_trends: ${error.message}`);
  for (const r of data) {
    const slug = slugOf.get(r.skill_id as string)!;
    out.set(slug, [...(out.get(slug) ?? []), { month: r.month as string, demand_pct: Number(r.demand_pct) }]);
  }
  return out;
}

/** Fetch every row of a query in 1000-row pages (PostgREST caps a response at 1000 rows). */
export async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) return rows;
  }
}
