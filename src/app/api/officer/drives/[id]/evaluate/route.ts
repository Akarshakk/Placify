import { z } from "zod";
import { AppError, getCollegeContext, ok, withHandler } from "@/lib/api";
import { evaluateDrive } from "@/lib/eligibility";

/** Evaluate the college's candidate students against the drive's active rule; counts + gained/lost vs the previous version. */
export const POST = withHandler(async (_req: Request, { params }: RouteContext<"/api/officer/drives/[id]/evaluate">) => {
  const ctx = await getCollegeContext("officer", "college_admin");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) throw new AppError(404, "Drive not found");
  return ok(await evaluateDrive(ctx.db, ctx.collegeId, id, ctx.userId));
});
