import { describe, expect, it } from "vitest";
import { evaluate, ruleBatches, ruleJdIds, ruleUsesSkills, RuleSchema, type FieldClause, type Rule } from "@/lib/engines/eligibility";
import type { Requirement } from "@/lib/engines/matching";

const rahul = { cgpa: 7.4, active_backlogs: 0, past_backlogs: 1, pct_10: 88, pct_12: 81.5, branch: "CSE", batch: 2027 };
const skills = [
  { slug: "sql", state: "verified" as const, confidence: 0.85 },
  { slug: "python", state: "verified" as const, confidence: 0.6 },
  { slug: "docker", state: "claimed" as const, confidence: 0.2 },
];
const one = (c: FieldClause) => evaluate(rahul, skills, { all: [c] }, 2);

describe("field ops", () => {
  it.each([
    [{ field: "cgpa", op: ">=", value: 7.5 }, false, "CGPA 7.4 < 7.5 (rule v2)"],
    [{ field: "cgpa", op: ">=", value: 7 }, true, "CGPA 7.4 >= 7 (rule v2)"],
    [{ field: "cgpa", op: ">", value: 7.4 }, false, "CGPA 7.4 <= 7.4 (rule v2)"],
    [{ field: "cgpa", op: "<", value: 8 }, true, "CGPA 7.4 < 8 (rule v2)"],
    [{ field: "past_backlogs", op: "<=", value: 0 }, false, "Past backlogs 1 > 0 (rule v2)"],
    [{ field: "active_backlogs", op: "==", value: 0 }, true, "Active backlogs 0 == 0 (rule v2)"],
    [{ field: "branch", op: "!=", value: "CSE" }, false, "Branch CSE == CSE (rule v2)"],
    [{ field: "branch", op: "in", value: ["IT", "DS"] }, false, "Branch CSE not in IT/DS (rule v2)"],
    [{ field: "branch", op: "not_in", value: ["MECH"] }, true, "Branch CSE not in MECH (rule v2)"],
    [{ field: "batch", op: "==", value: 2027 }, true, "Batch 2027 == 2027 (rule v2)"],
    [{ field: "pct_12", op: ">=", value: 85 }, false, "12th % 81.5 < 85 (rule v2)"],
  ] as [FieldClause, boolean, string][])("%o → %s", (c, passed, text) => {
    const e = one(c);
    expect(e.eligible).toBe(passed);
    expect(e.clauses[0].text).toBe(text);
    expect(e.inputs[c.field]).toBe(rahul[c.field]);
  });

  it("missing fact fails with a clear text", () => {
    const e = evaluate({ ...rahul, pct_10: null }, skills, { all: [{ field: "pct_10", op: ">=", value: 60 }] }, 1);
    expect(e.eligible).toBe(false);
    expect(e.failed[0].text).toBe("10th % not on file (rule v1)");
  });
});

describe("skill clauses", () => {
  it("verified passes, claimed/missing fail, minConfidence checked", () => {
    const e = evaluate(rahul, skills, { all: [{ skill: "sql", state: "verified" }, { skill: "docker", state: "verified" },
      { skill: "java", state: "verified" }, { skill: "python", state: "verified", minConfidence: 0.7 }] }, 3);
    expect(e.eligible).toBe(false);
    expect(e.failed.map((f) => f.text)).toEqual(["Docker not verified (rule v3)", "Java not verified (rule v3)",
      "Python verified at confidence 0.6 < 0.7 (rule v3)"]);
    expect(e.inputs.skills).toEqual({ sql: { state: "verified", confidence: 0.85 }, docker: { state: "claimed", confidence: 0.2 }, java: null,
      python: { state: "verified", confidence: 0.6 } });
  });
});

describe("roleMatch", () => {
  const req: Requirement = { label: "Data Analyst", roleSlug: null, skills: [
    { slug: "sql", name: "SQL", weight: 1, required: true }, { slug: "docker", name: "Docker", weight: 1, required: true }] };
  it("scores with match() against a JD requirement", () => {
    const rule: Rule = { all: [{ roleMatch: { jdId: "00000000-0000-4000-8000-000000000001", minScore: 60 } }] };
    const e = evaluate(rahul, skills, rule, 1, { jdRequirement: () => req });
    expect(e.eligible).toBe(false);
    expect(e.failed[0].text).toBe("Data Analyst match score 50 < 60 (rule v1)");
    expect(Object.values(e.inputs.matchScores as object)).toEqual([50]);
    expect(evaluate(rahul, skills, rule, 1).failed[0].text).toMatch(/not found/);
  });
});

describe("nesting", () => {
  const rule: Rule = { all: [{ field: "batch", op: "==", value: 2027 }, { any: [{ field: "cgpa", op: ">=", value: 8 }, { skill: "sql", state: "verified" }] }] };
  it("any passes if one child passes; its failed children are not reasons", () => {
    const e = evaluate(rahul, skills, rule, 1);
    expect(e.eligible).toBe(true);
    expect(e.failed).toEqual([]);
    expect(e.clauses).toHaveLength(3);
  });
  it("failed any lists every child as a reason", () => {
    const e = evaluate({ ...rahul, cgpa: 6 }, [], rule, 1);
    expect(e.eligible).toBe(false);
    expect(e.failed.map((f) => f.text)).toEqual(["CGPA 6 < 8 (rule v1)", "SQL not verified (rule v1)"]);
  });
  it("all + any on one node", () => {
    expect(evaluate(rahul, skills, { all: [{ field: "branch", op: "==", value: "CSE" }], any: [{ field: "cgpa", op: ">", value: 9 }] }, 1).eligible).toBe(false);
  });
});

describe("schema + helpers", () => {
  it("accepts nested rules, rejects bad ones", () => {
    expect(RuleSchema.safeParse({ all: [{ field: "cgpa", op: ">=", value: 7 }, { any: [{ skill: "sql", state: "verified" }] }] }).success).toBe(true);
    expect(RuleSchema.safeParse({}).success).toBe(false);
    expect(RuleSchema.safeParse({ all: [{ field: "branch", op: "in", value: "CSE" }] }).success).toBe(false);
    expect(RuleSchema.safeParse({ all: [{ field: "cgpa", op: ">=", value: "7" }] }).success).toBe(false);
    expect(RuleSchema.safeParse({ all: [{ skill: "basket-weaving", state: "verified" }] }).success).toBe(false);
    expect(RuleSchema.safeParse({ all: [{ roleMatch: { role: "backend", minScore: 50 } }] }).success).toBe(true);
    expect(RuleSchema.safeParse({ all: [{ field: "salary", op: ">=", value: 1 }] }).success).toBe(false);
  });
  it("helpers", () => {
    const r: Rule = { all: [{ field: "batch", op: "in", value: [2026, 2027] }, { any: [{ roleMatch: { jdId: "j1", minScore: 5 } }] }] };
    expect(ruleBatches(r)).toEqual([2026, 2027]);
    expect(ruleJdIds(r)).toEqual(["j1"]);
    expect(ruleUsesSkills(r)).toBe(true);
    expect(ruleUsesSkills({ all: [{ field: "cgpa", op: ">=", value: 7 }] })).toBe(false);
  });
});
