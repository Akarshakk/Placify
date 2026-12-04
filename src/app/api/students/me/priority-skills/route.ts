import { getCollegeContext, ok, withHandler } from "@/lib/api";
import { prioritySkills, requirementFromRole } from "@/lib/engines/matching";
import { marketTrends, pastHires, upcomingDriveJds } from "@/lib/placement";
import { loadSkills } from "@/lib/skill-views";
import { resolveRole } from "@/lib/student-role";

/** Role skills I haven't proven yet, ranked by role weight × upcoming-drive demand × market trend × past hires; each with its reason. */
export const GET = withHandler(async (req: Request) => {
  const ctx = await getCollegeContext("student");
  const role = await resolveRole(req, ctx);
  const requirement = requirementFromRole(role);
  const [skills, upcoming, past, trends] = await Promise.all([
    loadSkills(ctx.db, ctx.userId), upcomingDriveJds(ctx.db, ctx.collegeId), pastHires(ctx.collegeId), marketTrends(requirement.skills.map((s) => s.slug)),
  ]);
  const items = prioritySkills({ role: requirement, studentSkills: skills, upcoming: upcoming.map((d) => d.requirement), trends,
    pastHires: past.filter((d) => d.requirement.roleSlug === role).map((d) => ({ requirement: d.requirement, hires: d.hires })) });
  return ok({ role, label: requirement.label, items });
});
