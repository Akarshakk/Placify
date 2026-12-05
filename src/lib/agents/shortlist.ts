// Shortlisting agent: ranks a drive's applicants by the Phase 7 explainable match score and PROPOSES a
// shortlist (approvals). Nothing moves until an officer approves; the executor below then applies it.
import type { AuthContext } from "@/lib/api";
import { AppError } from "@/lib/api";
import { proposeAction, type Approval } from "@/lib/approvals";
import { auditUser } from "@/lib/audit";
import { reasonTexts } from "@/lib/eligibility";
import { match, requirementFromJd, type Requirement, type StudentSkill } from "@/lib/engines/matching";
import { fairnessCheck } from "@/lib/fairness";
import { notify } from "@/lib/notify";
import { fetchAll } from "@/lib/placement";
import { skillIdMap } from "@/lib/skills";

export const METHOD = "explainable match score; no hidden factors";
export type Candidate = { id: string; name: string; score: number; verifiedRequired: number; avgConfidence: number; reasons: string[] };

/** Pure: score desc; ties → more verified required skills, then higher mean confidence of matched skills, then name. */
export function rankApplicants(applicants: { id: string; name: string; skills: StudentSkill[]; ruleVersion?: number | null }[], req: Requirement,
  opts: { count?: number; minScore?: number } = {}): Candidate[] {
  return applicants.map((a) => {
    const m = match(a.skills, req);
    const conf = m.matched.length ? m.matched.reduce((s, x) => s + x.confidence, 0) / m.matched.length : 0;
    const reasons = [m.explanation];
    if (m.matched.length) reasons.push(`Verified: ${m.matched.map((x) => x.name).join(", ")}`);
    if (a.ruleVersion) reasons.push(`Eligible under rule v${a.ruleVersion}`);
    return { id: a.id, name: a.name, score: m.score, verifiedRequired: m.matched.filter((x) => x.required).length,
      avgConfidence: Math.round(conf * 100) / 100, reasons };
  })
    .filter((c) => c.score >= (opts.minScore ?? 0))
    .sort((a, b) => b.score - a.score || b.verifiedRequired - a.verifiedRequired || b.avgConfidence - a.avgConfidence || a.name.localeCompare(b.name))
    .slice(0, opts.count ?? Infinity);
}

/** Rank the drive's applicants (stage 'applied') against its JD and propose ONE shortlist approval. */
export async function proposeShortlist(ctx: AuthContext & { collegeId: string }, driveId: string, opts: { count?: number; minScore?: number }) {
  const { data: drive } = await ctx.db.from("drives").select("id, title, jds(role, extracted)").eq("id", driveId).maybeSingle();
  if (!drive) throw new AppError(404, "Drive not found");
  const jd = drive.jds as unknown as { role: string | null; extracted: unknown } | null;
  if (!jd) throw new AppError(422, "This drive has no JD to match against");
  const req = requirementFromJd(jd);
  if (!req.skills.length) throw new AppError(422, "The drive's JD has no mapped skills");

  const { data: apps, error } = await ctx.db.from("applications").select("student_id, students(full_name)").eq("drive_id", driveId).eq("stage", "applied");
  if (error) throw new AppError(500, "Could not load applications", error.message);
  if (!apps.length) throw new AppError(409, "No applicants in stage 'applied'");
  const studentIds = apps.map((a) => a.student_id as string);
  const ids = await skillIdMap();
  const slugOf = new Map([...ids].map(([s, id]) => [id, s]));
  const skillIds = req.skills.map((s) => ids.get(s.slug)).filter((x): x is string => !!x);
  const [rows, { data: decisions }] = await Promise.all([
    fetchAll<{ student_id: string; skill_id: string; state: StudentSkill["state"]; confidence: number | null; explanation: StudentSkill["explanation"] }>((a, b) =>
      ctx.db.from("student_skills").select("student_id, skill_id, state, confidence, explanation").in("student_id", studentIds).in("skill_id", skillIds).order("id").range(a, b)),
    ctx.db.from("eligibility_decisions").select("student_id, rule_version, eligible, failed_clauses").eq("drive_id", driveId).in("student_id", studentIds).order("created_at"),
  ]);
  const skillsOf = new Map<string, StudentSkill[]>();
  for (const r of rows) skillsOf.set(r.student_id, [...(skillsOf.get(r.student_id) ?? []),
    { slug: slugOf.get(r.skill_id)!, state: r.state, confidence: r.confidence === null ? null : Number(r.confidence), explanation: r.explanation }]);
  const latest = new Map((decisions ?? []).map((d) => [d.student_id as string, d]));

  const ranked = rankApplicants(apps.map((a) => ({ id: a.student_id as string, name: (a.students as unknown as { full_name: string }).full_name,
    skills: skillsOf.get(a.student_id as string) ?? [], ruleVersion: latest.get(a.student_id as string)?.eligible ? latest.get(a.student_id as string)!.rule_version : null })),
    req, opts);
  const notEligibleNow = ranked.filter((c) => latest.get(c.id) && !latest.get(c.id)!.eligible)
    .map((c) => ({ id: c.id, name: c.name, reasons: reasonTexts(latest.get(c.id)!.failed_clauses) }));
  const approval = await proposeAction({ collegeId: ctx.collegeId, type: "shortlist", proposedBy: "shortlist-agent", payload: {
    drive_id: driveId, drive: drive.title, requirement: req.label, applicants: apps.length, method: METHOD, filters: opts,
    students: ranked.map(({ id, name, score, reasons }) => ({ id, name, score, reasons })),
    ...(notEligibleNow.length ? { warnings: { noLongerEligible: notEligibleNow } } : {}),
  } });
  await auditUser(ctx, "shortlist_proposed", "drives", driveId, { approval_id: approval.id, proposed: ranked.length, applicants: apps.length });
  return { approval, proposed: ranked.length, applicants: apps.length };
}

/**
 * Executor for an approved 'shortlist': moves the approved students' applications applied → shortlisted
 * (stage_history via trigger), notifies them, audits, then runs the fairness hook. With an officer edit,
 * `payload_override.students` replaces the agent's list; ids that aren't applicants in 'applied' are skipped.
 */
export async function executeShortlist(approval: Approval, ctx: AuthContext) {
  // The officer may edit the student list; the drive always comes from the agent's proposal.
  const payload = { ...approval.payload, ...(approval.payload_override ?? {}), drive_id: approval.payload.drive_id } as
    { drive_id: string; drive?: string; students?: { id: string }[] };
  const wanted = (payload.students ?? []).map((s) => s.id).filter((x) => typeof x === "string");
  const { data: moved, error } = wanted.length
    ? await ctx.db.from("applications").update({ stage: "shortlisted" }).eq("drive_id", payload.drive_id).eq("stage", "applied")
      .in("student_id", wanted).select("id, student_id")
    : { data: [], error: null };
  if (error) throw new AppError(500, "Could not shortlist", error.message);
  const movedIds = (moved ?? []).map((m) => m.student_id as string);
  await notify(movedIds, { title: "You're shortlisted", body: `You have been shortlisted for ${payload.drive ?? "a drive"}. Watch for the next round's schedule.`,
    link: "/drives", email: { template: "shortlist", drive: payload.drive ?? "a drive" } });
  await auditUser(ctx, "shortlist_applied", "drives", payload.drive_id, { approval_id: approval.id, edited: !!approval.payload_override,
    shortlisted: movedIds.length, skipped: wanted.filter((id) => !movedIds.includes(id)) });
  // Fail-soft: the shortlist is already applied; a fairness-check error must not turn that into a 500.
  const fairness = await fairnessCheck(payload.drive_id).catch((e) => (console.error("[fairness] check failed", e), null));
  return { shortlisted: movedIds.length, skipped: wanted.length - movedIds.length, studentIds: movedIds, fairness };
}
