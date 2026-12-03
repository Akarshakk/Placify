import { getCollegeContext, ok, withHandler } from "@/lib/api";
import { groupByCategory, loadSkills } from "@/lib/skill-views";

/** My skills grouped by category, verified first, each with its explanation. */
export const GET = withHandler(async () => {
  const ctx = await getCollegeContext("student");
  return ok(groupByCategory(await loadSkills(ctx.db, ctx.userId)));
});
