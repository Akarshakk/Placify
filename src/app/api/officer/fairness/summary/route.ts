import { getCollegeContext, ok, withHandler } from "@/lib/api";
import { fairnessSummary } from "@/lib/fairness";

/** All drives of my college: worst impact ratio per attribute + flag counts. */
export const GET = withHandler(async () => {
  const ctx = await getCollegeContext("officer", "college_admin");
  return ok(await fairnessSummary(ctx.collegeId));
});
