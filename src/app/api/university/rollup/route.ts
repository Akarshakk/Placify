import { getAuthContext, ok, requireRole, withHandler } from "@/lib/api";

/** Per-college aggregates for the caller's university (the view filters by university; no student rows). */
export const GET = withHandler(async () => {
  const ctx = await getAuthContext();
  requireRole(ctx, "univ_admin");
  const { data, error } = await ctx.db.from("v_university_rollup").select("*").order("college_name");
  if (error) throw new Error(error.message);
  return ok(data);
});
