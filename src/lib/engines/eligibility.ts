// Eligibility rules: grammar (zod), evaluation with plain-English reasons, and the exact inputs used.
// Pure: no DB, no LLM. Role-match clauses use the Phase 7 match() score.
import { z } from "zod";
import { match, requirementFromRole, type Requirement, type StudentSkill } from "@/lib/engines/matching";
import { getStaticData } from "@/lib/static-data";

export const FIELDS = ["cgpa", "active_backlogs", "past_backlogs", "pct_10", "pct_12", "branch", "batch"] as const;
export const OPS = [">=", "<=", ">", "<", "==", "!=", "in", "not_in"] as const;
type Field = (typeof FIELDS)[number];
type Op = (typeof OPS)[number];
type Scalar = number | string;

export type FieldClause = { field: Field; op: Op; value: Scalar | Scalar[] };
export type SkillClause = { skill: string; state: "verified"; minConfidence?: number };
export type RoleMatchClause = { roleMatch: { jdId?: string; role?: string; minScore: number } };
export type Clause = FieldClause | SkillClause | RoleMatchClause;
export type Rule = { all?: (Clause | Rule)[]; any?: (Clause | Rule)[] };

const scalar = z.union([z.number(), z.string().min(1)]);
const FieldClauseSchema = z.strictObject({ field: z.enum(FIELDS), op: z.enum(OPS), value: z.union([scalar, z.array(scalar).min(1)]) })
  .refine((c) => ["in", "not_in"].includes(c.op) === Array.isArray(c.value), { message: "in/not_in need an array value; other ops a single value" })
  .refine((c) => !["<", "<=", ">", ">="].includes(c.op) || typeof c.value === "number", { message: "comparison ops need a number" });
const SkillClauseSchema = z.strictObject({
  skill: z.string().refine((s) => getStaticData().skills.some((k) => k.slug === s), { message: "unknown skill slug" }),
  state: z.literal("verified"),
  minConfidence: z.number().min(0).max(1).optional(),
});
const RoleMatchSchema = z.strictObject({
  roleMatch: z.strictObject({ jdId: z.uuid().optional(), role: z.string().optional(), minScore: z.number().min(0).max(100) })
    .refine((r) => !!r.jdId !== !!r.role, { message: "roleMatch needs exactly one of jdId or role" })
    .refine((r) => !r.role || getStaticData().roles.some((x) => x.slug === r.role), { message: "unknown role slug" }),
});
const NodeSchema: z.ZodType<Clause | Rule> = z.lazy(() => z.union([FieldClauseSchema, SkillClauseSchema, RoleMatchSchema, RuleSchema]));
export const RuleSchema: z.ZodType<Rule> = z.lazy(() => z.strictObject({ all: z.array(NodeSchema).min(1).optional(), any: z.array(NodeSchema).min(1).optional() })
  .refine((r) => !!(r.all || r.any), { message: "a rule needs `all` and/or `any`" }));

export type StudentFacts = { cgpa: number | null; active_backlogs: number | null; past_backlogs: number | null; pct_10: number | null;
  pct_12: number | null; branch: string | null; batch: number | null };
export type ClauseResult = { clause: Clause; passed: boolean; actual: unknown; expected: unknown; text: string };
export type Evaluation = {
  eligible: boolean;
  /** Every leaf clause with its result. */
  clauses: ClauseResult[];
  /** The leaves that explain an ineligible result (failed leaves of an `any` group that passed are not reasons). */
  failed: ClauseResult[];
  /** Exact values the decision used: facts, skills and match scores referenced by the rule. */
  inputs: Record<string, unknown>;
};

const LABEL: Record<Field, string> = { cgpa: "CGPA", active_backlogs: "Active backlogs", past_backlogs: "Past backlogs", pct_10: "10th %",
  pct_12: "12th %", branch: "Branch", batch: "Batch" };
const NEGATE: Record<Op, string> = { ">=": "<", "<=": ">", ">": "<=", "<": ">=", "==": "!=", "!=": "==", in: "not in", not_in: "in" };
const show = (v: Scalar | Scalar[]) => (Array.isArray(v) ? v.join("/") : String(v));

function test(op: Op, a: Scalar, b: Scalar | Scalar[]) {
  switch (op) {
    case ">=": return Number(a) >= Number(b);
    case "<=": return Number(a) <= Number(b);
    case ">": return Number(a) > Number(b);
    case "<": return Number(a) < Number(b);
    case "==": return String(a) === String(b);
    case "!=": return String(a) !== String(b);
    case "in": return (b as Scalar[]).some((x) => String(x) === String(a));
    case "not_in": return !(b as Scalar[]).some((x) => String(x) === String(a));
  }
}

export type EvalOptions = {
  /** Requirement for a roleMatch clause by JD id (the caller loads JDs); role slugs resolve from roles.json. */
  jdRequirement?: (jdId: string) => Requirement | null;
};

/** Evaluate a rule. Texts read like "CGPA 7.4 < 7.5 (rule v2)" / "SQL not verified (rule v2)". */
export function evaluate(student: StudentFacts, skills: StudentSkill[], rule: Rule, ruleVersion: number, opts: EvalOptions = {}): Evaluation {
  const v = `(rule v${ruleVersion})`;
  const bySlug = new Map(skills.map((s) => [s.slug, s]));
  const names = new Map(getStaticData().skills.map((s) => [s.slug, s.name]));
  const inputs: Record<string, unknown> = {};
  const clauses: ClauseResult[] = [];
  const bucket = (k: "skills" | "matchScores") => (inputs[k] ??= {}) as Record<string, unknown>;

  const leaf = (c: Clause): ClauseResult => {
    if ("field" in c) {
      const actual = student[c.field];
      inputs[c.field] = actual;
      if (actual === null || actual === undefined) return { clause: c, passed: false, actual: null, expected: `${c.op} ${show(c.value)}`, text: `${LABEL[c.field]} not on file ${v}` };
      const passed = test(c.op, actual, c.value);
      return { clause: c, passed, actual, expected: `${c.op} ${show(c.value)}`,
        text: `${LABEL[c.field]} ${actual} ${passed ? c.op.replace("_", " ") : NEGATE[c.op]} ${show(c.value)} ${v}` };
    }
    if ("skill" in c) {
      const s = bySlug.get(c.skill);
      const name = names.get(c.skill) ?? c.skill;
      const conf = s?.confidence ?? null;
      bucket("skills")[c.skill] = s ? { state: s.state, confidence: conf } : null;
      const verified = s?.state === "verified";
      const confOk = c.minConfidence === undefined || (conf ?? 0) >= c.minConfidence;
      const expected = c.minConfidence === undefined ? "verified" : `verified, confidence >= ${c.minConfidence}`;
      const text = !verified ? `${name} not verified ${v}`
        : !confOk ? `${name} verified at confidence ${conf ?? 0} < ${c.minConfidence} ${v}`
        : `${name} verified ${v}`;
      return { clause: c, passed: verified && confOk, actual: s ? { state: s.state, confidence: conf } : null, expected, text };
    }
    const rm = c.roleMatch;
    const req = rm.jdId ? opts.jdRequirement?.(rm.jdId) ?? null : requirementFromRole(rm.role!);
    const key = rm.jdId ? `jd:${rm.jdId}` : `role:${rm.role}`;
    if (!req) {
      bucket("matchScores")[key] = null;
      return { clause: c, passed: false, actual: null, expected: `>= ${rm.minScore}`, text: `Match requirement for ${key} not found ${v}` };
    }
    const score = match(skills, req).score;
    bucket("matchScores")[key] = score;
    const passed = score >= rm.minScore;
    return { clause: c, passed, actual: score, expected: `>= ${rm.minScore}`, text: `${req.label} match score ${score} ${passed ? ">=" : "<"} ${rm.minScore} ${v}` };
  };

  // Returns [passed, reasons]: reasons explain a failure of this node.
  const node = (n: Clause | Rule): [boolean, ClauseResult[]] => {
    if ("field" in n || "skill" in n || "roleMatch" in n) {
      const r = leaf(n as Clause);
      clauses.push(r);
      return [r.passed, r.passed ? [] : [r]];
    }
    const all = (n.all ?? []).map(node);
    const any = (n.any ?? []).map(node);
    const allOk = all.every(([p]) => p);
    const anyOk = !n.any || any.some(([p]) => p);
    const reasons = [...all.filter(([p]) => !p).flatMap(([, r]) => r), ...(anyOk ? [] : any.flatMap(([, r]) => r))];
    return [allOk && anyOk, reasons];
  };

  const [eligible, failed] = node(rule);
  return { eligible, clauses, failed, inputs };
}

/** Every leaf clause of a (nested) rule. */
export function ruleLeaves(rule: Rule): Clause[] {
  const out: Clause[] = [];
  const walk = (n: Clause | Rule): void => {
    if ("all" in n || "any" in n) [...((n as Rule).all ?? []), ...((n as Rule).any ?? [])].forEach(walk);
    else out.push(n as Clause);
  };
  walk(rule);
  return out;
}

/** True when the rule depends on skills (skill or roleMatch clauses): re-evaluate when skills change. */
export const ruleUsesSkills = (rule: Rule) => ruleLeaves(rule).some((c) => "skill" in c || "roleMatch" in c);

/** JD ids referenced by roleMatch clauses (so the caller can load their requirements once). */
export const ruleJdIds = (rule: Rule) => [...new Set(ruleLeaves(rule).flatMap((c) => ("roleMatch" in c && c.roleMatch.jdId ? [c.roleMatch.jdId] : [])))];

/** Batches named by a top-level `batch ==`/`in` clause, to narrow which students to load. null = no batch restriction. */
export function ruleBatches(rule: Rule): number[] | null {
  for (const n of rule.all ?? []) {
    if ("field" in n && n.field === "batch" && (n.op === "==" || n.op === "in")) return (Array.isArray(n.value) ? n.value : [n.value]).map(Number);
  }
  return null;
}
