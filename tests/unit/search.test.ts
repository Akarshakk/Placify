import { describe, expect, it } from "vitest";
import { rankSearch, type SearchStudent } from "@/lib/engines/search";

const repo = (url: string) => ({ title: "repo", url, type: "repo" });
const s = (id: string, cgpa: number, skills: SearchStudent["skills"]): SearchStudent => ({ id, full_name: id, branch: "CSE", batch: 2027, cgpa, skills });
const REQ = [{ slug: "sql", name: "SQL" }, { slug: "python", name: "Python" }];

describe("rankSearch", () => {
  const rows = rankSearch([
    s("a", 9.5, [{ slug: "sql", name: "SQL", state: "verified", confidence: 0.9, evidence: [repo("https://github.com/x/a")] }]),
    s("b", 6.1, [
      { slug: "sql", name: "SQL", state: "verified", confidence: 0.7, evidence: [{ title: "upload", url: "evidence/x.pdf", type: "upload" }] },
      { slug: "python", name: "Python", state: "verified", confidence: 0.7, evidence: [] },
    ]),
    s("c", 8, [{ slug: "sql", name: "SQL", state: "verified", confidence: 0.5, evidence: [] }, { slug: "python", name: "Python", state: "claimed", confidence: 0.2, evidence: [] }]),
  ], REQ, 0.6);

  it("ranks by requested skills verified, never by CGPA, and drops students with none above the threshold", () => {
    expect(rows.map((r) => r.id)).toEqual(["b", "a"]);
    expect(rows[0]).toMatchObject({ matchPct: 100, meanConfidence: 0.7 });
  });
  it("explains and only links public evidence", () => {
    expect(rows[1].why).toBe("1 of 2 requested skills verified with proof (SQL); Python not on the profile.");
    expect(rows[1].matchedVerified[0].topEvidence?.url).toBe("https://github.com/x/a");
    expect(rows[0].matchedVerified[0].topEvidence).toBeNull(); // an upload is never shown to recruiters
  });
});
