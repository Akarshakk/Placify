import { describe, expect, it } from "vitest";
import { blendDemand, extractSkills, isRising, monthlyDemand, scan } from "@/lib/engines/market";

describe("market engine", () => {
  it("keyword extraction: aliases + word boundaries", () => {
    expect(extractSkills("We use Golang and Postgres")).toEqual(expect.arrayContaining(["go", "postgresql"]));
    expect(extractSkills("Experience at Google preferred; go-to-market skills")).not.toContain("go");
    expect(extractSkills("Microservices in Go with Docker")).toEqual(expect.arrayContaining(["go", "docker"]));
    expect(extractSkills("JavaScript developer")).not.toContain("java");
    expect(extractSkills("Strong SQL and MS Excel")).toEqual(expect.arrayContaining(["sql", "excel"]));
  });

  it("monthly demand = share of that month's postings", () => {
    const { rows } = monthlyDemand([
      { text: "Docker and SQL", month: "2026-10-01" }, { text: "SQL only", month: "2026-10-01" },
      { text: "Docker", month: "2026-11-01" }, { text: "React", month: "2026-11-01" },
    ]);
    const get = (s: string, m: string) => rows.find((r) => r.slug === s && r.month === m)?.demand_pct;
    expect(get("sql", "2026-10-01")).toBe(100);
    expect(get("docker", "2026-10-01")).toBe(50);
    expect(get("docker", "2026-11-01")).toBe(50);
  });

  it("blends 0.5 JD + 0.3 Adzuna + 0.2 trend, redistributing missing weights", () => {
    expect(blendDemand({ jdPct: 40, adzunaPct: 30, trendPct: 20 })).toBe(33);
    expect(blendDemand({ jdPct: 40, adzunaPct: null, trendPct: 40 })).toBe(40);
    expect(blendDemand({ jdPct: null, adzunaPct: null, trendPct: 12 })).toBe(12);
  });

  it("rising + scan criticality ordering", () => {
    const up = [24, 27, 30, 33, 36, 40].map((v, i) => ({ month: `2026-0${i + 1}-01`, demand_pct: v }));
    expect(isRising(up)).toBe(true);
    expect(isRising(up.map((p) => ({ ...p, demand_pct: 30 })))).toBe(false);
    const rows = scan({ skills: [{ slug: "docker", name: "Docker" }, { slug: "sql", name: "SQL" }], cohort: 100,
      verified: new Map([["docker", 9], ["sql", 40]]), jdShare: new Map([["docker", 40], ["sql", 60]]), adzuna: new Map(), trends: new Map([["docker", up]]) });
    const d = rows.find((r) => r.skill === "docker")!;
    expect(d.demandPct).toBe(40);
    expect(d.supplyPct).toBe(9);
    expect(d.gap).toBe(31);
    expect(d.studentsAffected).toBe(91);
    expect(rows[0].skill).toBe("docker"); // 31×40×91 > 20×60×60
  });
});
