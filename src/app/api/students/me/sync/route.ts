import { getCollegeContext, ok, withHandler } from "@/lib/api";
import { syncAll } from "@/lib/connectors/sync";

/** Sync every consented source, one after another; returns a per-source summary (errors included). */
export const POST = withHandler(async () => {
  const ctx = await getCollegeContext("student");
  return ok(await syncAll(ctx.userId));
});
