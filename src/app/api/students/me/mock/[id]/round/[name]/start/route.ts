import { getCollegeContext, ok, withHandler } from "@/lib/api";
import { startRound } from "@/lib/mock";

/** Start the server-side clock for a timed round (aptitude 30 min, coding 60 min). Idempotent. */
export const POST = withHandler(async (_req: Request, { params }: RouteContext<"/api/students/me/mock/[id]/round/[name]/start">) => {
  const ctx = await getCollegeContext("student");
  const { id, name } = await params;
  return ok(await startRound(ctx, id, name));
});
