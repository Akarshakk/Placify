import { z } from "zod";
import { getCollegeContext, ok, withHandler } from "@/lib/api";

const Query = z.object({
  entity: z.string().trim().min(1).max(64).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

/** Latest audit entries for the caller's college (RLS: officer/college_admin of that college only). */
export const GET = withHandler(async (req: Request) => {
  const { entity, limit } = Query.parse(Object.fromEntries(new URL(req.url).searchParams));
  const ctx = await getCollegeContext("officer", "college_admin");
  let q = ctx.db.from("audit_log")
    .select("id, actor_id, actor_type, action, entity, entity_id, payload, prev_hash, hash, created_at")
    .eq("college_id", ctx.collegeId).order("id", { ascending: false }).limit(limit);
  if (entity) q = q.eq("entity", entity);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return ok(data);
});
