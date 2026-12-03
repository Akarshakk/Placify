import { getCollegeContext, ok, withHandler } from "@/lib/api";

type Row = { id: string; type: string; title: string | null; url: string | null; observed_at: string | null; status: string; created_at: string;
  meta: Record<string, any> | null }; // eslint-disable-line @typescript-eslint/no-explicit-any

/** The few meta fields worth showing per evidence type. */
function keyMeta(e: Row) {
  const m = e.meta ?? {};
  switch (e.type) {
    case "repo": {
      const langs = Object.entries((m.languages ?? {}) as Record<string, number>).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([l]) => l);
      return { languages: langs, commits: m.coherence?.commitCount, distinctDays: m.coherence?.distinctDays, coherenceScore: m.coherence?.coherenceScore,
        singleDumpRisk: m.coherence?.singleDumpRisk, deps: (m.deps ?? []).length, files: (m.files ?? []).length, owner_verified: m.owner_verified };
    }
    case "leetcode": return { totalSolved: m.totalSolved, byDifficulty: m.byDifficulty, owner_verified: m.owner_verified };
    case "codeforces": return { rating: m.rating, maxRating: m.maxRating, contests: m.contests, owner_verified: m.owner_verified };
    case "badge": case "cert": return { name_match: m.name_match, owner_verified: m.owner_verified, issuer: m.issuer };
    case "upload": return { kind: m.kind, claimed_skills: m.claimed_skills };
    case "mentor": return { attests: m.attests, skills: m.skills };
    case "linkedin": case "resume": return { skills: m.skillSlugs, claimedOnly: true };
    default: return {};
  }
}

/** My evidence, newest first (RLS: own rows only). */
export const GET = withHandler(async () => {
  const ctx = await getCollegeContext("student");
  const { data, error } = await ctx.db.from("evidence").select("id, type, title, url, observed_at, status, created_at, meta")
    .eq("student_id", ctx.userId).order("observed_at", { ascending: false, nullsFirst: false }).returns<Row[]>();
  if (error) throw new Error(error.message);
  return ok(data.map(({ meta: _m, ...e }) => ({ ...e, meta: keyMeta({ ...e, meta: _m }) })));
});
