import { z } from "zod";
import { getCollegeContext, ok, parseBody, withHandler } from "@/lib/api";
import { submitAptitude } from "@/lib/mock";

const Body = z.object({ answers: z.record(z.uuid(), z.number().int().min(0).max(3)) });

/** Graded on the server from question_secrets; late submissions are graded and flagged. */
export const POST = withHandler(async (req: Request, { params }: RouteContext<"/api/students/me/mock/[id]/aptitude/submit">) => {
  const ctx = await getCollegeContext("student");
  const { answers } = await parseBody(req, Body);
  return ok(await submitAptitude(ctx, (await params).id, answers));
});
