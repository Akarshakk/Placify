import { z } from "zod";
import { getCollegeContext, ok, parseBody, withHandler } from "@/lib/api";
import { startQuiz } from "@/lib/mock";

const Body = z.object({ skill: z.string().min(1).max(60) });

/** 10-question skill quiz for re-verification (≥ 70% → quiz evidence). */
export const POST = withHandler(async (req: Request) => {
  const ctx = await getCollegeContext("student");
  const { skill } = await parseBody(req, Body);
  return ok(await startQuiz(ctx, skill), 201);
});
