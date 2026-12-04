import { z } from "zod";
import { getCollegeContext, ok, parseBody, withHandler } from "@/lib/api";
import { runRisk } from "@/lib/risk";

const Body = z.object({ batch: z.number().int().min(2000).max(2100) });

/** Risk agent: score the batch's unplaced students, propose ONE risk_flag approval (nobody is notified yet). */
export const POST = withHandler(async (req: Request) => {
  const ctx = await getCollegeContext("officer", "college_admin");
  const { batch } = await parseBody(req, Body);
  return ok(await runRisk(ctx, batch), 201);
});
