import { getCollegeContext, ok, withHandler } from "@/lib/api";
import { getAttempt } from "@/lib/mock";

/** Completed → the report; in progress → safe questions + round state. */
export const GET = withHandler(async (_req: Request, { params }: RouteContext<"/api/students/me/mock/[id]">) => {
  const ctx = await getCollegeContext("student");
  return ok(await getAttempt(ctx, (await params).id));
});
