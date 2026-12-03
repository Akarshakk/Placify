import { getCollegeContext, ok, withHandler } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";

const WHAT_WE_STORE = [
  { category: "Academic record", data: "Name, DOB, roll no, branch, batch, 10th/12th %, CGPA, backlogs",
    why: "To check drive eligibility. Your college supplies or confirms these; only your college's placement staff can see them." },
  { category: "Fairness data (optional)", data: "Gender and category, only if you consent",
    why: "Used only to check that shortlists treat groups fairly. Never used to rank you, never shown to recruiters." },
  { category: "Connected sources", data: "Public profiles you connect (GitHub, LeetCode, Codeforces, Credly, Coursera, LinkedIn)",
    why: "Read-only, to turn your real work into verified skills. Turn consent off and we delete the evidence from that source." },
  { category: "Skills and evidence", data: "Skills with their state (claimed / verified / expired) and the links proving them",
    why: "So you, your college and (with your consent) recruiters can see why a skill is verified." },
  { category: "Mock drives and learning paths", data: "Scores, weak topics, tasks you complete",
    why: "To show where you lose marks and what to practise next." },
  { category: "Sharing with companies", data: "Which companies may view your profile",
    why: "Recruiters see your profile only if you said yes to their company AND your college approved their access." },
  { category: "Activity log", data: "Who changed or viewed your records, and when",
    why: "A tamper-evident audit trail, so every decision about you can be checked later." },
];

/** My consents, who viewed my profile, and a plain-language summary of what is stored and why. */
export const GET = withHandler(async () => {
  const ctx = await getCollegeContext("student");
  const [sources, shares, views] = await Promise.all([
    ctx.db.from("sources").select("type, handle, consent_on, owner_verified, consent_granted_at, revoked_at, last_synced")
      .eq("student_id", ctx.userId).order("type"),
    ctx.db.from("share_consents").select("company_id, granted, updated_at, companies(name)").eq("student_id", ctx.userId),
    // Students have no RLS read on profile_views; read only their own rows and expose company + time, not the recruiter.
    createAdminClient().from("profile_views").select("viewed_at, recruiters(companies(name))")
      .eq("student_id", ctx.userId).eq("college_id", ctx.collegeId).order("viewed_at", { ascending: false }).limit(50),
  ]);
  for (const r of [sources, shares, views]) if (r.error) throw new Error(r.error.message);

  const companyName = (c: unknown) => (Array.isArray(c) ? c[0]?.name : (c as { name?: string } | null)?.name) ?? null;
  return ok({
    sources: sources.data,
    shareConsents: (shares.data ?? []).map((s) => ({ companyId: s.company_id, company: companyName(s.companies), granted: s.granted, updatedAt: s.updated_at })),
    profileViews: (views.data ?? []).map((v) => {
      const rec = (Array.isArray(v.recruiters) ? v.recruiters[0] : v.recruiters) as { companies?: unknown } | null;
      return { company: companyName(rec?.companies), viewedAt: v.viewed_at };
    }),
    whatWeStore: WHAT_WE_STORE,
  });
});
