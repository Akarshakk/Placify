import { z } from "zod";
import { AppError, getCollegeContext, ok, withHandler } from "@/lib/api";
import { analyzeDrive } from "@/lib/fairness";

const Query = z.object({ drive_id: z.uuid() });

/** Four-fifths impact ratios for one drive: eligible → shortlisted → offered, by gender / category / branch (+ gender×category). */
export const GET = withHandler(async (req: Request) => {
  const ctx = await getCollegeContext("officer", "college_admin");
  const { drive_id } = Query.parse(Object.fromEntries(new URL(req.url).searchParams));
  const { data: drive } = await ctx.db.from("drives").select("id, college_id, title").eq("id", drive_id).maybeSingle(); // RLS: own college
  if (!drive) throw new AppError(404, "Drive not found");
  return ok(await analyzeDrive(drive));
});
