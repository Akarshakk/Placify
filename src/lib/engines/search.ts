// Recruiter search: rank by how many of the requested skills are Verified (at or above minConfidence), then by their
// mean confidence. Nothing else (no CGPA, branch, gender, category or age) affects the order.

export type SearchSkill = { slug: string; name: string; state: "claimed" | "verified" | "expired"; confidence: number | null; evidence: { title: string | null; url: string | null; type: string }[] };
export type SearchStudent = { id: string; full_name: string; branch: string | null; batch: number | null; cgpa: number | null; skills: SearchSkill[] };

export const SORT_EXPLANATION =
  "Sorted by how many of the requested skills are Verified with proof (at or above the confidence threshold), then by the mean confidence of those skills. Nothing else is used: CGPA, branch, gender, category and age never affect the order.";

/** Evidence a recruiter may follow: public links only (no uploads, mentor notes or resumes). */
export const PUBLIC_EVIDENCE = new Set(["repo", "commit", "leetcode", "codeforces", "badge", "cert", "linkedin"]);
export const publicEvidence = (ev: SearchSkill["evidence"]) => ev.find((e) => PUBLIC_EVIDENCE.has(e.type) && e.url) ?? null;

const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

export function rankSearch(students: SearchStudent[], requested: { slug: string; name: string }[], minConfidence: number) {
  const results = students.map((s) => {
    const mine = new Map(s.skills.map((k) => [k.slug, k]));
    const matchedVerified: { skill: string; slug: string; confidence: number; topEvidence: { title: string | null; url: string } | null }[] = [];
    const unproven: { skill: string; slug: string; state: string; confidence: number | null }[] = [];
    const missingRequested: string[] = [];
    for (const r of requested) {
      const k = mine.get(r.slug);
      if (k?.state === "verified" && (k.confidence ?? 0) >= minConfidence) {
        const ev = publicEvidence(k.evidence);
        matchedVerified.push({ skill: r.name, slug: r.slug, confidence: k.confidence ?? 0, topEvidence: ev ? { title: ev.title, url: ev.url! } : null });
      } else if (k) unproven.push({ skill: r.name, slug: r.slug, state: k.state === "verified" ? "verified (below threshold)" : k.state, confidence: k.confidence });
      else missingRequested.push(r.name);
    }
    const meanConfidence = matchedVerified.length ? Math.round((100 * matchedVerified.reduce((a, m) => a + m.confidence, 0)) / matchedVerified.length) / 100 : 0;
    const matchPct = requested.length ? Math.round((100 * matchedVerified.length) / requested.length) : 0;
    const parts = [`${matchedVerified.length} of ${requested.length} requested skills verified with proof${matchedVerified.length ? ` (${list(matchedVerified.map((m) => m.skill))})` : ""}`];
    if (unproven.length) parts.push(`${list(unproven.map((u) => u.skill))} not verified yet`);
    if (missingRequested.length) parts.push(`${list(missingRequested)} not on the profile`);
    return { id: s.id, name: s.full_name, branch: s.branch, batch: s.batch, cgpa: s.cgpa, matchPct, meanConfidence, matchedVerified, unproven, missingRequested, why: `${parts.join("; ")}.` };
  });
  return results
    .filter((r) => r.matchedVerified.length > 0)
    .sort((a, b) => b.matchedVerified.length - a.matchedVerified.length || b.meanConfidence - a.meanConfidence || a.name.localeCompare(b.name));
}
