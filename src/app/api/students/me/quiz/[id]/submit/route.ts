import { z } from "zod";
import { getCollegeContext, ok, parseBody, withHandler } from "@/lib/api";
import { submitQuiz } from "@/lib/mock";

const Body = z.object({ answers: z.record(z.uuid(), z.number().int().min(0).max(3)) });

export const POST = withHandler(async (req: Request, { params }: RouteContext<"/api/students/me/quiz/[id]/submit">) => {
  const ctx = await getCollegeContext("student");
  const { answers } = await parseBody(req, Body);
  return ok(await submitQuiz(ctx, (await params).id, answers));
});
