import { z } from "zod";
import { ok, withHandler } from "@/lib/api";
import { getRecruiterContext, searchCandidates } from "@/lib/recruiter";
import { limitBucket } from "@/lib/accounts";

// strict: filters on gender, category, age or anything else are refused (400), not silently ignored.
const Query = z.object({
  skills: z.string().trim().min(1).max(500).transform((s) => [...new Set(s.split(",").map((x) => x.trim().toLowerCase()).filter(Boolean))]).pipe(z.array(z.string()).min(1).max(10)),
  minConfidence: z.coerce.number().min(0).max(1).default(0.6),
  branch: z.string().trim().min(1).max(20).transform((s) => s.toUpperCase()).optional(),
  batch: z.coerce.number().int().min(2000).max(2100).optional(),
  drive_id: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
}).strict();

/**
 * Search consented students by verified skills (?skills=sql,python&minConfidence=0.6&branch&batch&drive_id). With drive_id: only
 * students eligible for that drive. Each result: matchPct, matchedVerified (with public evidence), unproven, missingRequested, why.
 */
export const GET = withHandler(async (req: Request) => {
  const ctx = await getRecruiterContext();
  await limitBucket("search", ctx.userId);
  const q = Query.parse(Object.fromEntries(new URL(req.url).searchParams));
  return ok(await searchCandidates(ctx, q));
});
