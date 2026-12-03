import { AppError, getCollegeContext, ok, withHandler } from "@/lib/api";
import { auditUser } from "@/lib/audit";
import { loadSkills } from "@/lib/skill-views";
import { skillIdMap } from "@/lib/skills";
import { createAdminClient } from "@/lib/supabase/admin";

/** One skill with its explanation and state history. */
export const GET = withHandler(async (_req: Request, { params }: RouteContext<"/api/students/me/skills/[slug]">) => {
  const { slug } = await params;
  const ctx = await getCollegeContext("student");
  const skill = (await loadSkills(ctx.db, ctx.userId)).find((s) => s.slug === slug);
  if (!skill) throw new AppError(404, `No ${slug} skill on your profile`);
  const skillId = (await skillIdMap()).get(slug)!;
  const { data: history, error } = await ctx.db.from("skill_state_history").select("from_state, to_state, reason, evidence_id, created_at")
    .eq("student_id", ctx.userId).eq("skill_id", skillId).order("created_at", { ascending: false }).limit(50);
  if (error) throw new Error(error.message);
  return ok({ ...skill, history });
});

/** Remove a skill I claimed myself (only while it is still 'claimed'). */
export const DELETE = withHandler(async (_req: Request, { params }: RouteContext<"/api/students/me/skills/[slug]">) => {
  const { slug } = await params;
  const ctx = await getCollegeContext("student");
  const skillId = (await skillIdMap()).get(slug);
  if (!skillId) throw new AppError(404, `Unknown skill ${slug}`);
  const { data, error } = await createAdminClient().from("student_skills").delete()
    .eq("student_id", ctx.userId).eq("skill_id", skillId).eq("state", "claimed").eq("origin", "self").select("id");
  if (error) throw new Error(error.message);
  if (!data.length) throw new AppError(409, "Only skills you claimed yourself and that are still unverified can be removed");
  await auditUser(ctx, "skill_unclaimed", "student_skills", data[0].id, { slug });
  return ok({ removed: slug });
});
