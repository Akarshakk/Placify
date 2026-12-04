import { getCollegeContext, ok, withHandler } from "@/lib/api";
import { completeMock } from "@/lib/mock";

/** Finish: report (rounds, weak topics, marks lost, summary) + mock evidence → skills recomputed. */
export const POST = withHandler(async (_req: Request, { params }: RouteContext<"/api/students/me/mock/[id]/complete">) => {
  const ctx = await getCollegeContext("student");
  return ok(await completeMock(ctx, (await params).id));
});
