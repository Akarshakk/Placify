import { describe, expect, it, vi } from "vitest";
import { extractJd, normalizeJd, suggestRule } from "@/lib/agents/jd-extractor";
import { generateJSON } from "@/lib/llm";

// Fake LLM: unit tests never call Gemini.
vi.mock("@/lib/llm", () => ({ generateJSON: vi.fn() }));
import { guessRoleSlug, match, prioritySkills, requirementFromJd, requirementFromRole, risingBoost, type Requirement } from "@/lib/engines/matching";

const req: Requirement = { label: "Backend", roleSlug: "backend", skills: [
  { slug: "java", name: "Java", weight: 1, required: true },
  { slug: "sql", name: "SQL", weight: 1, required: true },
  { slug: "docker", name: "Docker", weight: 0.5, required: false },
  { slug: "redis", name: "Redis", weight: 0.5, required: false },
] };

describe("match()", () => {
  it("scores only verified skills, weighted", () => {
    const m = match([
      { slug: "java", state: "verified", confidence: 0.8, explanation: { evidence: [{ title: "api-repo", url: "https://github.com/x/api", type: "repo" }] } },
      { slug: "sql", state: "claimed", confidence: 0.2 },
      { slug: "docker", state: "verified", confidence: 0.7 },
    ], req);
    expect(m.score).toBe(50); // (1 + 0.5) / 3
    expect(m.matched.map((s) => s.slug)).toEqual(["java", "docker"]);
    expect(m.matched[0].topEvidence?.url).toBe("https://github.com/x/api");
  });

  it("claimed and expired are unproven; no row is missing", () => {
    const m = match([{ slug: "sql", state: "claimed", confidence: 0.2 }, { slug: "java", state: "expired", confidence: 0.6 }], req);
    expect(m.score).toBe(0);
    expect(m.unproven.map((s) => [s.slug, s.state])).toEqual([["java", "expired"], ["sql", "claimed"]]);
    expect(m.missing.map((s) => s.slug)).toEqual(["docker", "redis"]);
    expect(m.explanation).toBe("Matches 0 of 4 required skills with proof; Java and SQL are unproven; Docker and Redis are missing.");
  });

  it("all verified → 100", () => {
    expect(match(req.skills.map((s) => ({ slug: s.slug, state: "verified" as const, confidence: 0.8 })), req).score).toBe(100);
  });

  it("role and JD requirements", () => {
    expect(requirementFromRole("backend").skills.length).toBeGreaterThan(3);
    const jd = requirementFromJd({ role: "Backend Engineer", extracted: { skills: [{ slug: "java", weight: 1, required: true }, { slug: "nope", weight: 1, required: true }] } });
    expect(jd).toMatchObject({ roleSlug: "backend", skills: [{ slug: "java", name: "Java" }] });
    expect(guessRoleSlug("Graduate Engineer Trainee – Software")).toBe("sde");
  });
});

describe("JD normalization", () => {
  it("maps names, weights must 1.0 / nice 0.5, keeps unmapped, drafts a rule", () => {
    const e = normalizeJd({ role: "Backend Developer", required_skills: [{ name: "Spring Boot", importance: "must" }, { name: "Postgres", importance: "nice" },
      { name: "Fortran 77 wizardry", importance: "must" }], min_cgpa: 7, branches: ["Computer Engineering", "IT"], max_backlogs: 0 }, "x");
    expect(e.skills).toEqual([{ slug: "spring-boot", weight: 1, required: true }, { slug: "postgresql", weight: 0.5, required: false }]);
    expect(e.unmapped).toEqual([{ name: "Fortran 77 wizardry", importance: "must" }]);
    expect(suggestRule(e)).toEqual({ all: [{ field: "cgpa", op: ">=", value: 7 }, { field: "active_backlogs", op: "==", value: 0 },
      { field: "branch", op: "in", value: ["CSE", "IT"] }] });
  });
});

describe("extractJd (fake LLM)", () => {
  it("one model call, normalized output", async () => {
    vi.mocked(generateJSON).mockResolvedValueOnce({ role: "", required_skills: [{ name: "React.js", importance: "must" }], ctc_lpa: 7 });
    const e = await extractJd("We need React developers…", "Frontend Developer");
    expect(generateJSON).toHaveBeenCalledTimes(1);
    expect(e).toMatchObject({ role: "Frontend Developer", roleSlug: "frontend", skills: [{ slug: "react", weight: 1, required: true }], ctc_lpa: 7 });
  });
});

describe("priority skills", () => {
  it("ranks unverified role skills by the four factors", () => {
    const series = (a: number, b: number) => Array.from({ length: 6 }, (_, i) => ({ month: `2026-0${i + 1}-01`, demand_pct: a + ((b - a) * i) / 5 }));
    expect(risingBoost(series(20, 30))).toBe(0.5);
    expect(risingBoost(series(20, 20))).toBe(0);
    const items = prioritySkills({ role: req, studentSkills: [{ slug: "java", state: "verified", confidence: 0.8 }],
      upcoming: [req, { ...req, skills: req.skills.filter((s) => s.slug !== "redis") }],
      trends: new Map([["docker", series(20, 26)]]), pastHires: [{ requirement: req, hires: 3 }] });
    expect(items.map((i) => i.slug)).toEqual(["sql", "docker", "redis"]);
    expect(items[0].priority).toBe(4); // 1 × 2 × 1 × 2
    expect(items[1].reason).toMatch(/market demand rising/);
  });
});
