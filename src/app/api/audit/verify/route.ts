import { getCollegeContext, ok, withHandler } from "@/lib/api";

/** Recompute the caller's college audit hash chain: { ok, total, first_broken_id }. */
export const GET = withHandler(async () => {
  const ctx = await getCollegeContext("officer", "college_admin");
  const { data, error } = await ctx.db.rpc("verify_audit_chain", { p_college: ctx.collegeId }).single();
  if (error) throw new Error(error.message);
  return ok(data);
});
