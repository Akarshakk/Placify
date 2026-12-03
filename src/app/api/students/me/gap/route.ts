import { getCollegeContext, ok, withHandler } from "@/lib/api";
import { match, requirementFromRole } from "@/lib/engines/matching";
import { loadSkills } from "@/lib/skill-views";
import { resolveRole } from "@/lib/student-role";

/** My gap for a role: verified (matched) vs unproven (claimed/expired) vs missing, with the score's reasoning. */
export const GET = withHandler(async (req: Request) => {
  const ctx = await getCollegeContext("student");
  const role = await resolveRole(req, ctx);
  const requirement = requirementFromRole(role);
  return ok({ role, label: requirement.label, ...match(await loadSkills(ctx.db, ctx.userId), requirement) });
});
