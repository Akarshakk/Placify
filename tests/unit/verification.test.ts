import { describe, expect, it } from "vitest";
import { computeSkills, type EvidenceInput, type ExistingSkill } from "@/lib/engines/verification";
import { getStaticData } from "@/lib/static-data";

const { skills } = getStaticData();
const NOW = new Date("2026-12-01T00:00:00Z");
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000).toISOString();
let n = 0;
const ev = (type: string, meta: Record<string, unknown>, observedDaysAgo = 10, title = `${type} ${++n}`): EvidenceInput =>
  ({ id: `ev-${++n}`, type, title, url: `https://example.com/${n}`, observed_at: daysAgo(observedDaysAgo), created_at: daysAgo(1), status: "accepted", meta });
const repo = (languages: Record<string, number>, commitCount: number, distinctDays: number, extra: Record<string, unknown> = {}) =>
  ev("repo", { owner_verified: true, languages, files: [], deps: [], coherence: { commitCount, distinctDays, spanDays: distinctDays,
    singleDumpRisk: commitCount <= 2, coherenceScore: Math.min(1, commitCount / 20) * 0.5 + Math.min(1, distinctDays / 10) * 0.5 }, ...extra });
const run = (evidence: EvidenceInput[], existing: ExistingSkill[] = []) => computeSkills({ evidence, existing, skills, now: NOW });
const get = (rows: ReturnType<typeof run>, slug: string) => rows.find((r) => r.slug === slug);
const claimed = (slug: string, origin = "resume"): ExistingSkill => ({ slug, state: "claimed", confidence: 0.2, evidence_ids: [], origin, verified_at: null });

describe("verification engine", () => {
  it("python repo with 10 commits over 5 days → verified", () => {
    const py = get(run([repo({ Python: 40_000 }, 10, 5)]), "python")!;
    expect(py.state).toBe("verified");
    expect(py.confidence).toBe(0.6);
    expect(py.explanation.summary).toMatch(/verified by GitHub/);
    expect(py.expires_at).toBe(new Date(Date.parse(daysAgo(10)) + 365 * 86_400_000).toISOString());
  });

  it("single-dump repo → claimed 0.4 with an integrity note", () => {
    const py = get(run([repo({ Python: 60_000 }, 1, 1)]), "python")!;
    expect(py.state).toBe("claimed");
    expect(py.confidence).toBe(0.4);
    expect(py.explanation.integrityNotes[0]).toMatch(/walkthrough or live modification task/);
  });

  it("repo of an unverified GitHub owner never verifies", () => {
    const py = get(run([repo({ Python: 40_000 }, 10, 5, { owner_verified: false })]), "python")!;
    expect(py.state).toBe("claimed");
  });

  it("resume-only skill stays claimed at 0.2", () => {
    const rows = run([ev("resume", { skills: ["Python"], skillSlugs: ["python"] })], [claimed("python")]);
    expect(get(rows, "python")).toMatchObject({ state: "claimed", confidence: 0.2 });
    expect(rows).toHaveLength(1); // no rows invented from the resume itself
  });

  it("14-month-old evidence → expired", () => {
    const py = get(run([repo({ Python: 40_000 }, 10, 5)].map((e) => ({ ...e, observed_at: daysAgo(425) }))), "python")!;
    expect(py.state).toBe("expired");
    expect(py.explanation.summary).toMatch(/older than 12 months/);
  });

  it("LeetCode 45 DP problems → dynamic-programming verified 0.85", () => {
    const dp = get(run([ev("leetcode", { owner_verified: true, totalSolved: 120, byTag: { "dynamic-programming": 45 } })]), "dynamic-programming")!;
    expect(dp).toMatchObject({ state: "verified", confidence: 0.85 });
  });

  it("LeetCode 100+ solved verifies the DSA umbrella skills", () => {
    const rows = run([ev("leetcode", { owner_verified: true, totalSolved: 120, byTag: {} })]);
    expect(get(rows, "data-structures")).toMatchObject({ state: "verified", confidence: 0.8 });
    expect(get(rows, "algorithms")?.state).toBe("verified");
  });

  it("LeetCode with unverified owner → not verified", () => {
    const rows = run([ev("leetcode", { owner_verified: false, totalSolved: 300, byTag: { "dynamic-programming": 80 } })]);
    expect(get(rows, "dynamic-programming")).toBeUndefined();
  });

  it("two independent source types add a confidence bonus", () => {
    const rows = run([repo({ Python: 40_000 }, 10, 5), ev("quiz", { skill: "python", score: 85 })]);
    expect(get(rows, "python")).toMatchObject({ state: "verified", confidence: 0.65 });
  });

  it("extra qualifying repos and high coherence raise repo confidence, capped at 0.9", () => {
    const rows = run([repo({ Python: 40_000 }, 30, 12), repo({ Python: 40_000 }, 30, 12), repo({ Python: 40_000 }, 30, 12)]);
    expect(get(rows, "python")!.confidence).toBe(0.9);
  });

  it("Codeforces rating ≥ 1200 verifies DSA umbrella skills", () => {
    const rows = run([ev("codeforces", { owner_verified: true, rating: 1350, acceptedByTag: { dp: 12 } })]);
    expect(get(rows, "algorithms")).toMatchObject({ state: "verified", confidence: 0.8 });
    expect(get(rows, "dynamic-programming")?.state).toBe("verified");
  });

  it("mentor attestation and badge with name match verify at 0.7; low name match doesn't", () => {
    const rows = run([ev("mentor", { skills: ["sql"], mentor: "Prof. Rao" }), ev("badge", { name_match: 0.95 }, 10, "AWS Certified Cloud Practitioner"),
      ev("cert", { name_match: 0.4, valid: true }, 10, "Docker Essentials")]);
    expect(get(rows, "sql")).toMatchObject({ state: "verified", confidence: 0.7 });
    expect(get(rows, "aws")).toMatchObject({ state: "verified", confidence: 0.7 });
    expect(get(rows, "docker")?.state).toBe("claimed");
  });

  it("expiring within 30 days is flagged", () => {
    const py = get(run([{ ...repo({ Python: 40_000 }, 10, 5), observed_at: daysAgo(350) }]), "python")!;
    expect(py).toMatchObject({ state: "verified", expiring_soon: true });
  });

  it("pending uploads never verify", () => {
    const rows = run([{ ...ev("mentor", { skills: ["sql"] }), status: "pending_attestation" }]);
    expect(get(rows, "sql")).toBeUndefined();
  });
});
