import { getCollegeContext, ok, withHandler } from "@/lib/api";
import { getPath } from "@/lib/learning-path";
import { resolveRole } from "@/lib/student-role";

/** My learning path for ?role (default: target role): React Flow graph + tasks with live statuses. Built on first read. */
export const GET = withHandler(async (req: Request) => {
  const ctx = await getCollegeContext("student");
  return ok(await getPath(ctx.userId, await resolveRole(req, ctx)));
});
