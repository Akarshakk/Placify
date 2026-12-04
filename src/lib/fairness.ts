// DB side of the fairness check: load drive stages (service role; callers check access), analyze,
// propose a 'fairness_review' when a NEW flag appears, and the acknowledge-only executor.
import type { AuthContext } from "@/lib/api";
import type { Approval } from "@/lib/approvals";
import { auditUser } from "@/lib/audit";
import { analyzeStage, flagKeys, impactTable, METHODOLOGY, type Attribute, type Person, type StageResult } from "@/lib/engines/fairness";
import { fetchAll } from "@/lib/placement";
import { createAdminClient } from "@/lib/supabase/admin";

const REACHED = new Set(["shortlisted", "test", "interview", "offer"]);
const ATTRS: Attribute[] = ["gender", "category", "branch", "gender_x_category"];
const db = () => createAdminClient();

type App = { id: string; drive_id: string; student_id: string; stage: string; stage_history: { stage: string }[] | null };
type Decision = { drive_id: string; student_id: string; eligible: boolean; created_at: string };
type Data = { people: Map<string, Person>; apps: Map<string, App[]>; decisions: Map<string, Decision[]>; offered: Set<string> };

const reached = (a: App) => REACHED.has(a.stage) || (a.stage_history ?? []).some((h) => REACHED.has(h.stage));
const group = <T extends { drive_id: string }>(rows: T[]) => rows.reduce((m, r) => m.set(r.drive_id, [...(m.get(r.drive_id) ?? []), r]), new Map<string, T[]>());

/** Everything the analysis needs for a set of colleges, in a handful of paged queries. */
async function load(collegeIds: string[], driveIds?: string[]): Promise<Data> {
  const [col, vals] = driveIds ? ["drive_id", driveIds] : ["college_id", collegeIds];
  const [students, colleges, apps, decisions, offers] = await Promise.all([
    fetchAll<{ id: string; college_id: string; gender: string | null; category: string | null; branch: string | null; fairness_consent: boolean }>((a, b) =>
      db().from("students").select("id, college_id, gender, category, branch, fairness_consent").in("college_id", collegeIds).order("id").range(a, b)),
    db().from("colleges").select("id, tier").in("id", collegeIds),
    fetchAll<App>((a, b) => db().from("applications").select("id, drive_id, student_id, stage, stage_history").in(col, vals).order("id").range(a, b)),
    fetchAll<Decision>((a, b) => db().from("eligibility_decisions").select("drive_id, student_id, eligible, created_at").in(col, vals).order("id").range(a, b)),
    fetchAll<{ application_id: string }>((a, b) => db().from("offers").select("application_id").in("college_id", collegeIds).order("id").range(a, b)),
  ]);
  const tier = new Map((colleges.data ?? []).map((c) => [c.id as string, c.tier as number | null]));
  const people = new Map(students.map((s) => [s.id, { id: s.id, gender: s.fairness_consent ? s.gender : null, category: s.fairness_consent ? s.category : null,
    branch: s.branch, tier: tier.get(s.college_id) ?? null, consent: s.fairness_consent }]));
  return { people, apps: group(apps), decisions: group(decisions), offered: new Set(offers.map((o) => o.application_id)) };
}

/** eligible (pool: students with a decision; latest per student) → shortlisted (pool: applicants) → offered (pool: shortlisted). */
function stagesFor(driveId: string, d: Data, attrs = ATTRS): StageResult[] {
  const person = (id: string) => d.people.get(id);
  const latest = new Map<string, Decision>();
  for (const x of d.decisions.get(driveId) ?? []) if ((latest.get(x.student_id)?.created_at ?? "") < x.created_at) latest.set(x.student_id, x);
  const eligPool = [...latest.values()].map((x) => person(x.student_id)).filter((p): p is Person => !!p);
  const apps = (d.apps.get(driveId) ?? []).filter((a) => a.stage !== "withdrawn");
  const appPool = apps.map((a) => person(a.student_id)).filter((p): p is Person => !!p);
  const short = apps.filter(reached);
  const shortPool = short.map((a) => person(a.student_id)).filter((p): p is Person => !!p);
  return [
    // Branch is an explicit eligibility criterion the officer sets, so it isn't tested at this stage.
    analyzeStage("eligible", eligPool, new Set([...latest.values()].filter((x) => x.eligible).map((x) => x.student_id)), attrs.filter((a) => a !== "branch")),
    analyzeStage("shortlisted", appPool, new Set(short.map((a) => a.student_id)), attrs),
    analyzeStage("offered", shortPool, new Set(short.filter((a) => a.stage === "offer" || d.offered.has(a.id)).map((a) => a.student_id)), attrs),
  ];
}

const flagList = (stages: StageResult[]) => stages.flatMap((s) => s.attributes.flatMap((a) => a.groups.filter((g) => g.flagged)
  .map((g) => ({ stage: s.stage, attribute: a.attribute, group: g.group, n: g.n, rate: g.rate, impactRatio: g.impactRatio, pValue: g.pValue }))));

export async function analyzeDrive(drive: { id: string; college_id: string; title: string | null }) {
  const stages = stagesFor(drive.id, await load([drive.college_id], [drive.id]));
  return { drive: { id: drive.id, title: drive.title }, stages, flags: flagList(stages), methodology: METHODOLOGY };
}

/** Every drive of a college: worst ratio per attribute (any stage) + flag count. */
export async function fairnessSummary(collegeId: string) {
  const [{ data: drives, error }, d] = await Promise.all([
    db().from("drives").select("id, title, status, drive_date").eq("college_id", collegeId).order("drive_date", { ascending: false }),
    load([collegeId]),
  ]);
  if (error) throw new Error(`drives: ${error.message}`);
  const rows = drives.filter((x) => d.apps.has(x.id) || d.decisions.has(x.id)).map((x) => {
    const stages = stagesFor(x.id, d);
    const worst = Object.fromEntries(ATTRS.map((a) => {
      const r = stages.map((s) => s.attributes.find((t) => t.attribute === a)?.worstRatio ?? null).filter((v): v is number => v !== null);
      return [a, r.length ? Math.min(...r) : null];
    }));
    return { drive: { id: x.id, title: x.title, status: x.status, drive_date: x.drive_date }, worstRatio: worst, flags: flagKeys(stages).length };
  });
  return { drives: rows, flaggedDrives: rows.filter((r) => r.flags > 0).length, methodology: METHODOLOGY };
}

/** University view: tier comparison (shortlisted / offered over all drives) + per-college flag counts. Aggregates only. */
export async function universityFairness(universityId: string) {
  const { data: colleges, error } = await db().from("colleges").select("id, name, code, tier").eq("university_id", universityId).order("name");
  if (error) throw new Error(`colleges: ${error.message}`);
  const ids = colleges.map((c) => c.id as string);
  const d = await load(ids);
  const all = [...d.apps.values()].flat().filter((a) => a.stage !== "withdrawn");
  const pool = all.map((a) => d.people.get(a.student_id)).filter((p): p is Person => !!p);
  const short = all.filter(reached);
  const shortPool = short.map((a) => d.people.get(a.student_id)).filter((p): p is Person => !!p);
  const perCollege = await Promise.all(colleges.map(async (c) => {
    const s = await fairnessSummary(c.id as string);
    return { college: { name: c.name, code: c.code, tier: c.tier }, drives: s.drives.length, flaggedDrives: s.flaggedDrives,
      worstGenderRatio: Math.min(...s.drives.map((x) => x.worstRatio.gender ?? 1), 1) };
  }));
  return {
    tiers: {
      shortlisted: (impactTable(pool, new Set(short.map((a) => a.student_id)), "tier")),
      offered: (impactTable(shortPool, new Set(short.filter((a) => a.stage === "offer" || d.offered.has(a.id)).map((a) => a.student_id)), "tier")),
    },
    colleges: perCollege, methodology: METHODOLOGY,
  };
}

/**
 * Hook after a shortlist is applied or an offer recorded: analyze; when a flag appears that no earlier
 * fairness_review for this drive already raised, propose one (officers are notified by proposeAction).
 */
export async function fairnessCheck(driveId: string) {
  const { data: drive } = await db().from("drives").select("id, college_id, title").eq("id", driveId).maybeSingle();
  if (!drive) return null;
  const result = await analyzeDrive(drive as { id: string; college_id: string; title: string | null });
  const keys = flagKeys(result.stages);
  const { data: prev } = await db().from("approvals").select("payload").eq("type", "fairness_review").eq("college_id", drive.college_id).eq("payload->>drive_id", driveId);
  const seen = new Set((prev ?? []).flatMap((p) => ((p.payload as { flagKeys?: string[] })?.flagKeys ?? [])));
  const fresh = keys.filter((k) => !seen.has(k));
  if (!fresh.length) return { flags: result.flags.length, proposed: null };
  const { proposeAction } = await import("@/lib/approvals");
  const approval = await proposeAction({ collegeId: drive.college_id as string, type: "fairness_review", proposedBy: "fairness-agent",
    payload: { drive_id: driveId, drive: drive.title, flags: result.flags, flagKeys: keys, newFlags: fresh, methodology: METHODOLOGY } });
  return { flags: result.flags.length, proposed: approval.id };
}

/** fairness_review executor: the officer acknowledges with a note. Selections are never changed automatically. */
export async function executeFairnessReview(approval: Approval, ctx: AuthContext) {
  await auditUser(ctx, "fairness_acknowledged", "approvals", approval.id, { drive_id: approval.payload.drive_id, note: approval.note, flags: approval.payload.newFlags });
  return { acknowledged: true, changedSelections: false };
}
