import { z } from "zod";
import { getCollegeContext, ok, parseBody, withHandler } from "@/lib/api";
import { answerInterview } from "@/lib/mock";

const Body = z.object({ answer: z.string().trim().min(5).max(6000) });

/** One graded answer (one LLM call, cached by question + answer): score 0–3 → 4 marks. */
export const POST = withHandler(async (req: Request, { params }: RouteContext<"/api/students/me/mock/[id]/interview/[qid]/answer">) => {
  const ctx = await getCollegeContext("student");
  const { answer } = await parseBody(req, Body);
  const { id, qid } = await params;
  return ok(await answerInterview(ctx, id, qid, answer));
});
