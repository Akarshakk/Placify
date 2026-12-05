// DB side of the eligibility engine: bulk evaluation of a drive, single-student re-evaluation after skill
// changes, and decision readers. Rules and texts come from src/lib/engines/eligibility.ts.
import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/api";
import { audit } from "@/lib/audit";
import { evaluate, ruleBatches, ruleJdIds, ruleLeaves, ruleUsesSkills, type ClauseResult, type Rule, type StudentFacts } from "@/lib/engines/eligibility";
import { requirementFromJd, requirementFromRole, type Requirement, type StudentSkill } from "@/lib/engines/matching";
import { notify } from "@/lib/notify";
import { fetchAll } from "@/lib/placement";
import { forgetCollege } from "@/lib/cache";
import { skillIdMap } from "@/lib/skills";
import { createAdminClient } from "@/lib/supabase/admin";

/** Drive statuses students can see and apply to. Seeded/older rows may say "open". */
export const PUBLISHED = ["published", "open"];

const FACTS = "id, full_name, cgpa, active_backlogs, past_backlogs, pct_10, pct_12, branch, batch";
type StudentRow = StudentFacts & { id: string; full_name: string };
type RuleRow = { id: string; version: number; rule: Rule; drive_id: string };
type DecisionRow = { id: string; student_id: string; drive_id: string; rule_id: string; rule_version: number; eligible: boolean;
  inputs: Record<string, unknown> | null; failed_clauses: unknown; created_at: string };

const facts = (s: StudentRow): StudentFacts => ({ cgpa: num(s.cgpa), active_backlogs: num(s.active_backlogs), past_backlogs: num(s.past_backlogs),
  pct_10: num(s.pct_10), pct_12: num(s.pct_12), branch: s.branch, batch: num(s.batch) });
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

/** Reason texts of a stored decision (engine rows carry `text`; very old rows `message`). */
export const reasonTexts = (failed: unknown): string[] =>
  Array.isArray(failed) ? failed.map((f: { text?: string; message?: string }) => f.text ?? f.message ?? "").filter(Boolean) : [];

const isOverride = (d: Pick<DecisionRow, "inputs"> | undefined) => !!d?.inputs && "override" in d.inputs;

/** Requirements for the JDs a rule's roleMatch clauses reference. */
async function jdRequirements(db: SupabaseClient, rule: Rule): Promise<Map<string, Requirement>> {
  const ids = ruleJdIds(rule);
  if (!ids.length) return new Map();
  const { data, error } = await db.from("jds").select("id, role, extracted").in("id", ids);
  if (error) throw new Error(`jds: ${error.message}`);
  return new Map((data ?? []).map((j) => [j.id as string, requirementFromJd(j)]));
}

/** Skill slugs a rule needs loaded: skill clauses + every skill of the roleMatch requirements. */
function neededSlugs(rule: Rule, reqs: Map<string, Requirement>): string[] {
  const out = new Set<string>();
  for (const c of ruleLeaves(rule)) {
    if ("skill" in c) out.add(c.skill);
    if ("roleMatch" in c) {
      const req = c.roleMatch.jdId ? reqs.get(c.roleMatch.jdId) : requirementFromRole(c.roleMatch.role!);
      req?.skills.forEach((s) => out.add(s.slug));
    }
  }
  return [...out];
}

/** Latest decision per student (rows sorted oldest → newest). */
const latestBy = (rows: DecisionRow[], pred: (d: DecisionRow) => boolean = () => true) =>
  rows.filter(pred).reduce((m, d) => m.set(d.student_id, d), new Map<string, DecisionRow>());

/**
 * Evaluate every candidate student of the drive's college against the active rule, in one pass:
 * students (narrowed by the rule's batch clause, else current students), only the skills the rule needs,
 * and prior decisions are each loaded once. Students whose latest decision for this exact rule is an appeal
 * override keep it. Returns counts + gained/lost vs the previous rule version.
 */
export async function evaluateDrive(db: SupabaseClient, collegeId: string, driveId: string, actorId: string) {
  const t0 = Date.now();
  forgetCollege(collegeId); // publish/evaluate change what students see
  const { data: drive } = await db.from("drives").select("id, title, active_rule_id").eq("id", driveId).maybeSingle();
  if (!drive) throw new AppError(404, "Drive not found");
  if (!drive.active_rule_id) throw new AppError(409, "This drive has no eligibility rule yet");
  const { data: active, error: rErr } = await db.from("eligibility_rules").select("id, version, rule, drive_id").eq("id", drive.active_rule_id).single<RuleRow>();
  if (rErr) throw new AppError(500, "Could not load rule", rErr.message);

  const batches = ruleBatches(active.rule);
  const reqs = await jdRequirements(db, active.rule);
  const slugs = neededSlugs(active.rule, reqs);
  const ids = await skillIdMap();
  const slugOf = new Map([...ids].map(([s, id]) => [id, s]));
  const skillIds = slugs.map((s) => ids.get(s)).filter((x): x is string => !!x);

  const [students, skillRows, prior] = await Promise.all([
    fetchAll<StudentRow>((a, b) => {
      const q = db.from("students").select(FACTS).eq("college_id", collegeId);
      return (batches ? q.in("batch", batches) : q.is("outcome", null)).order("id").range(a, b);
    }),
    skillIds.length
      ? fetchAll<{ student_id: string; skill_id: string; state: StudentSkill["state"]; confidence: number | null }>((a, b) =>
        db.from("student_skills").select("student_id, skill_id, state, confidence").eq("college_id", collegeId).in("skill_id", skillIds).order("id").range(a, b))
      : Promise.resolve([]),
    fetchAll<DecisionRow>((a, b) => db.from("eligibility_decisions").select("id, student_id, drive_id, rule_id, rule_version, eligible, inputs, failed_clauses, created_at")
      .eq("drive_id", driveId).order("created_at").order("id").range(a, b)),
  ]);
  const skillsOf = new Map<string, StudentSkill[]>();
  for (const r of skillRows) {
    const list = skillsOf.get(r.student_id) ?? [];
    list.push({ slug: slugOf.get(r.skill_id)!, state: r.state, confidence: num(r.confidence) });
    skillsOf.set(r.student_id, list);
  }
  const latestThisRule = latestBy(prior, (d) => d.rule_id === active.id);
  const previous = latestBy(prior, (d) => d.rule_version < active.version);

  const rows = [];
  const result = new Map<string, boolean>();
  let overridesKept = 0;
  for (const s of students) {
    if (isOverride(latestThisRule.get(s.id))) {
      overridesKept++;
      result.set(s.id, true);
      continue;
    }
    const e = evaluate(facts(s), skillsOf.get(s.id) ?? [], active.rule, active.version, { jdRequirement: (id) => reqs.get(id) ?? null });
    result.set(s.id, e.eligible);
    rows.push({ college_id: collegeId, student_id: s.id, drive_id: driveId, rule_id: active.id, rule_version: active.version,
      inputs: e.inputs, eligible: e.eligible, failed_clauses: e.failed });
  }
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await db.from("eligibility_decisions").insert(rows.slice(i, i + 500));
    if (error) throw new AppError(500, "Could not save decisions", error.message);
  }

  const name = new Map(students.map((s) => [s.id, s.full_name]));
  const diff = (want: boolean) => [...previous].filter(([id, d]) => result.has(id) && d.eligible !== want && result.get(id) === want)
    .map(([id]) => ({ student_id: id, name: name.get(id) ?? null }));
  const prevVersion = previous.size ? Math.max(...[...previous.values()].map((d) => d.rule_version)) : null;
  const eligible = [...result.values()].filter(Boolean).length;
  const summary = { drive_id: driveId, ruleId: active.id, ruleVersion: active.version, evaluated: result.size, eligible, ineligible: result.size - eligible,
    overridesKept, previousVersion: prevVersion, gained: diff(true), lost: diff(false), ms: Date.now() - t0 };
  await audit({ collegeId, actorId, actorType: "user", action: "eligibility_evaluated", entity: "drives", entityId: driveId,
    payload: { ...summary, gained: summary.gained.length, lost: summary.lost.length } });
  return summary;
}

/**
 * After a student's skills change: re-evaluate them for published drives whose active rule depends on skills.
 * Inserts a decision only when the outcome or reasons changed (an appeal override for the same rule stands).
 * Service role; single student, so cheap.
 */
export async function reevaluateStudent(studentId: string) {
  const db = createAdminClient();
  const { data: s } = await db.from("students").select(`${FACTS}, college_id`).eq("id", studentId).maybeSingle();
  if (!s) return { reevaluated: 0, changed: 0 };
  const { data: drives, error } = await db.from("drives").select("id, title, active_rule_id").eq("college_id", s.college_id)
    .in("status", PUBLISHED).not("active_rule_id", "is", null);
  if (error) throw new Error(`drives: ${error.message}`);
  if (!drives?.length) return { reevaluated: 0, changed: 0 };
  const { data: rules } = await db.from("eligibility_rules").select("id, version, rule, drive_id").in("id", drives.map((d) => d.active_rule_id)).returns<RuleRow[]>();
  const skillRules = (rules ?? []).filter((r) => ruleUsesSkills(r.rule));
  if (!skillRules.length) return { reevaluated: 0, changed: 0 };

  const { data: sk } = await db.from("student_skills").select("state, confidence, skills(slug)").eq("student_id", studentId);
  const skills: StudentSkill[] = (sk ?? []).map((r) => ({ slug: (r.skills as unknown as { slug: string }).slug, state: r.state, confidence: num(r.confidence) }));
  const { data: prior } = await db.from("eligibility_decisions").select("id, student_id, drive_id, rule_id, rule_version, eligible, inputs, failed_clauses, created_at")
    .eq("student_id", studentId).in("drive_id", skillRules.map((r) => r.drive_id)).order("created_at").returns<DecisionRow[]>();
  const latest = (prior ?? []).reduce((m, d) => m.set(d.drive_id, d), new Map<string, DecisionRow>());

  const inserts = [];
  const becameEligible: string[] = [];
  for (const rule of skillRules) {
    const reqs = await jdRequirements(db, rule.rule);
    const e = evaluate(facts(s as StudentRow), skills, rule.rule, rule.version, { jdRequirement: (id) => reqs.get(id) ?? null });
    const last = latest.get(rule.drive_id);
    if (last?.rule_id === rule.id && (isOverride(last) ? true : last.eligible === e.eligible
      && reasonTexts(last.failed_clauses).join("|") === e.failed.map((f: ClauseResult) => f.text).join("|"))) continue;
    inserts.push({ college_id: s.college_id, student_id: studentId, drive_id: rule.drive_id, rule_id: rule.id, rule_version: rule.version,
      inputs: { ...e.inputs, trigger: "skills_changed" }, eligible: e.eligible, failed_clauses: e.failed });
    if (e.eligible && !last?.eligible) becameEligible.push(drives.find((d) => d.id === rule.drive_id)?.title ?? "a drive");
  }
  if (inserts.length) {
    const { error: insErr } = await db.from("eligibility_decisions").insert(inserts);
    if (insErr) throw new Error(`eligibility_decisions: ${insErr.message}`);
    await audit({ collegeId: s.college_id, actorId: null, actorType: "system", action: "eligibility_reevaluated", entity: "students", entityId: studentId,
      payload: { drives: inserts.map((i) => ({ drive_id: i.drive_id, eligible: i.eligible, rule_version: i.rule_version })) } });
  }
  if (becameEligible.length) {
    await notify([studentId], { title: "You are now eligible", body: `Your newly verified skills make you eligible for: ${becameEligible.join(", ")}.`, link: "/drives" });
  }
  return { reevaluated: skillRules.length, changed: inserts.length };
}

/**
 * Executor for an approved 'eligibility_override' proposal: like an approved appeal, a new decision (eligible, same rule
 * version) whose inputs carry override = { approval_id, by, note }. The original decision stays as it was.
 */
export async function executeEligibilityOverride(
  approval: { id: string; college_id: string; payload: Record<string, unknown>; note: string | null },
  ctx: { userId: string },
) {
  const studentId = approval.payload.student_id as string | undefined;
  const driveId = approval.payload.drive_id as string | undefined;
  if (!studentId || !driveId) throw new AppError(422, "The proposal doesn't name a student and a drive");
  const db = createAdminClient();
  const { data: orig } = await db.from("eligibility_decisions").select("rule_id, rule_version, inputs, failed_clauses, eligible, drives(title)")
    .eq("college_id", approval.college_id).eq("student_id", studentId).eq("drive_id", driveId)
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (!orig) throw new AppError(409, "This student has no eligibility decision for that drive yet: run the eligibility check first");
  const title = (orig.drives as unknown as { title: string } | null)?.title ?? "the drive";
  if (orig.eligible) return { alreadyEligible: true };
  const { data: dec, error } = await db.from("eligibility_decisions").insert({
    college_id: approval.college_id, student_id: studentId, drive_id: driveId, rule_id: orig.rule_id, rule_version: orig.rule_version,
    eligible: true, failed_clauses: orig.failed_clauses,
    inputs: { ...(orig.inputs as object), override: { approval_id: approval.id, by: ctx.userId, note: approval.note } },
  }).select("id").single();
  if (error) throw new AppError(500, "Could not record the override", error.message);
  forgetCollege(approval.college_id);
  await audit({ collegeId: approval.college_id, actorId: ctx.userId, actorType: "user", action: "eligibility_overridden", entity: "eligibility_decisions",
    entityId: dec.id, payload: { approval_id: approval.id, student_id: studentId, drive_id: driveId } });
  await notify([studentId], { title: "You're now eligible", body: `The placement office made an exception: you can apply for ${title}.${approval.note ? ` Note: ${approval.note}` : ""}`,
    link: `/drives/${driveId}` });
  return { decisionId: dec.id };
}
