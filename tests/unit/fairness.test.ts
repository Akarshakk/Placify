import { describe, expect, it } from "vitest";
import { analyzeStage, fisherExact, flagKeys, impactTable, METHODOLOGY, type Person } from "@/lib/engines/fairness";

let id = 0;
const people = (n: number, p: Partial<Person>) => Array.from({ length: n }, () => ({ id: `s${++id}`, gender: null, category: null, branch: "CSE", tier: 1, consent: true, ...p }));
const pick = (ps: Person[], k: number) => ps.slice(0, k).map((p) => p.id);

describe("fairness (four-fifths)", () => {
  it("impact ratio = rate / best rate; < 0.8 flagged with a p-value", () => {
    const men = people(50, { gender: "M", category: "GEN" });
    const women = people(30, { gender: "F", category: "GEN" });
    const sel = new Set([...pick(men, 25), ...pick(women, 8)]); // 0.5 vs 0.267
    const t = impactTable([...men, ...women], sel, "gender");
    const f = t.groups.find((g) => g.group === "F")!;
    expect(t.groups.find((g) => g.group === "M")!.impactRatio).toBe(1);
    expect(f.impactRatio).toBe(0.533);
    expect(f.flagged).toBe(true);
    expect(f.pValue).toBeGreaterThan(0);
    expect(f.pValue).toBeLessThan(0.1);
    expect(t.flagged).toEqual(["F"]);
    expect(t.worstRatio).toBe(0.533);
  });

  it("suppresses groups with n < 10 or < 2% of the pool; never flags them", () => {
    const a = people(40, { category: "GEN" });
    const b = people(9, { category: "ST" });
    const t = impactTable([...a, ...b], new Set(pick(a, 20)), "category");
    const st = t.groups.find((g) => g.group === "ST")!;
    expect(st.suppressed).toBe(true);
    expect(st.note).toBe("insufficient data");
    expect(st.flagged).toBe(false);
    expect(t.worstRatio).toBe(null); // only one comparable group
  });

  it("only consenting students count for gender/category; branch uses everyone", () => {
    const yes = people(20, { gender: "F", consent: true });
    const no = people(20, { gender: "F", consent: false });
    expect(impactTable([...yes, ...no], new Set(), "gender").groups[0].n).toBe(20);
    expect(impactTable([...yes, ...no], new Set(), "branch").groups[0].n).toBe(40);
    expect(analyzeStage("eligible", [...yes, ...no], new Set(), ["gender"]).consentCoverage).toBe(0.5);
  });

  it("intersectional only when every cell n >= 10", () => {
    const small = [...people(12, { gender: "M", category: "GEN" }), ...people(5, { gender: "F", category: "SC" })];
    expect(impactTable(small, new Set(), "gender_x_category").groups).toEqual([]);
    const big = [...people(12, { gender: "M", category: "GEN" }), ...people(12, { gender: "F", category: "GEN" })];
    expect(impactTable(big, new Set(), "gender_x_category").groups.length).toBe(2);
  });

  it("a fair stage has no flags; flag keys are stable", () => {
    const m = people(30, { gender: "M" });
    const f = people(30, { gender: "F" });
    const fair = analyzeStage("shortlisted", [...m, ...f], new Set([...pick(m, 12), ...pick(f, 11)]), ["gender"]);
    expect(flagKeys([fair])).toEqual([]);
    const unfair = analyzeStage("shortlisted", [...m, ...f], new Set([...pick(m, 15), ...pick(f, 5)]), ["gender"]);
    expect(flagKeys([unfair])).toEqual(["shortlisted:gender:F"]);
    expect(METHODOLOGY).toMatch(/1607\.4\(D\)/);
  });

  it("Fisher exact: symmetric table → 1, extreme table → small", () => {
    expect(fisherExact(5, 5, 5, 5)).toBe(1);
    expect(fisherExact(10, 0, 0, 10)).toBeLessThan(0.001);
  });
});
