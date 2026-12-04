import { AppError, getAuthContext, ok, requireRole, withHandler } from "@/lib/api";
import { universityFairness } from "@/lib/fairness";

/** University roll-up: college-tier comparison + flag counts per college. Aggregates only, no student rows. */
export const GET = withHandler(async () => {
  const ctx = await getAuthContext();
  requireRole(ctx, "univ_admin");
  if (!ctx.universityId) throw new AppError(403, "No university on this account");
  return ok(await universityFairness(ctx.universityId));
});
