import { getCollegeContext, ok, withHandler } from "@/lib/api";
import { syncIdentities } from "@/lib/sources";

/** Mirror my linked GitHub / LinkedIn identities into sources (owner-verified). */
export const POST = withHandler(async () => {
  const ctx = await getCollegeContext("student");
  return ok(await syncIdentities(ctx.user));
});
