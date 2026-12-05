import { getCollegeContext, ok, withHandler } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * What the placement office has set up for me: my mentor, upcoming workshops for my batch on skills I haven't
 * verified, and whether my academics were checked against college records. Students can't read staff profiles or
 * workshops under RLS, so the service role reads exactly those rows, scoped to my own college, batch and branch.
 */
export const GET = withHandler(async () => {
  const ctx = await getCollegeContext("student");
  const { data: me, error } = await ctx.db.from("students").select("batch, branch, mentor_id, academics_verified").eq("id", ctx.userId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!me) return ok({ mentor: null, workshops: [], academicsVerified: false });

  const admin = createAdminClient();
  const today = new Date().toISOString().slice(0, 10);
  const [mentor, workshops, verified] = await Promise.all([
    me.mentor_id ? admin.from("profiles").select("full_name, role").eq("id", me.mentor_id).eq("college_id", ctx.collegeId).maybeSingle().then((r) => r.data) : null,
    me.batch
      ? admin
          .from("workshops")
          .select("id, title, date, branch, skill_id, skills(slug, name)")
          .eq("college_id", ctx.collegeId)
          .eq("batch", me.batch)
          .gte("date", today)
          .order("date")
          .limit(10)
          .then((r) => r.data ?? [])
      : [],
    ctx.db.from("student_skills").select("skill_id").eq("student_id", ctx.userId).eq("state", "verified").then((r) => new Set((r.data ?? []).map((x) => x.skill_id as string))),
  ]);

  return ok({
    mentor: mentor ? { name: mentor.full_name, role: mentor.role } : null,
    academicsVerified: !!me.academics_verified,
    workshops: workshops
      .filter((w) => (!w.branch || w.branch === me.branch) && !verified.has(w.skill_id as string))
      .map((w) => ({ id: w.id, title: w.title, date: w.date, skill: w.skills as unknown as { slug: string; name: string } | null })),
  });
});
