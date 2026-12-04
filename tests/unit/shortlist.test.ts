import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/llm", () => ({ generateJSON: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createUserClient: vi.fn(), getBearerToken: vi.fn() }));
import { rankApplicants } from "@/lib/agents/shortlist";
import type { Requirement } from "@/lib/engines/matching";

const req: Requirement = { label: "Backend", roleSlug: "backend", skills: [
  { slug: "java", name: "Java", weight: 1, required: true },
  { slug: "sql", name: "SQL", weight: 1, required: true },
  { slug: "docker", name: "Docker", weight: 1, required: false },
] };
const v = (slug: string, confidence = 0.8) => ({ slug, state: "verified" as const, confidence });

describe("rankApplicants", () => {
  const applicants = [
    { id: "a", name: "Asha", skills: [v("java"), v("docker")] }, // 66.7, 1 required
    { id: "b", name: "Bala", skills: [v("java"), v("sql")], ruleVersion: 2 }, // 66.7, 2 required
    { id: "c", name: "Chitra", skills: [v("java", 0.9), v("sql", 0.9)] }, // 66.7, 2 required, higher confidence
    { id: "d", name: "Dev", skills: [v("java"), v("sql"), v("docker")] }, // 100
    { id: "e", name: "Esha", skills: [{ slug: "java", state: "claimed" as const, confidence: 0.2 }] }, // 0: claimed adds nothing
  ];
  it("orders by score, then verified required skills, then confidence", () => {
    expect(rankApplicants(applicants, req).map((c) => c.id)).toEqual(["d", "c", "b", "a", "e"]);
  });
  it("count and minScore filter; reasons are plain and explain the score", () => {
    const r = rankApplicants(applicants, req, { count: 2, minScore: 50 });
    expect(r.map((c) => c.id)).toEqual(["d", "c"]);
    const b = rankApplicants(applicants, req).find((c) => c.id === "b")!;
    expect(b.reasons).toEqual(["Matches 2 of 3 required skills with proof; Docker is missing.", "Verified: Java, SQL", "Eligible under rule v2"]);
    expect(rankApplicants(applicants, req, { minScore: 1 }).some((c) => c.id === "e")).toBe(false);
  });
});
