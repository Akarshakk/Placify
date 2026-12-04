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
  // Name each human actor so the log reads "Ravi Kakkar (officer)" instead of a bare id.
  const ids = [...new Set(data.map((e) => e.actor_id).filter((x): x is string => !!x))];
  const { data: people } = ids.length ? await ctx.db.from("profiles").select("id, full_name, role").in("id", ids) : { data: [] };
  const byId = new Map((people ?? []).map((p) => [p.id, { full_name: p.full_name, role: p.role }]));
  return ok(data.map((e) => ({ ...e, actor: e.actor_id ? byId.get(e.actor_id) ?? null : null })));
});
