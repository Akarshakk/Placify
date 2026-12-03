import { ok, withHandler } from "@/lib/api";
import { integrations } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";

export const GET = withHandler(async () => {
  // `colleges` exists from Phase 1 on, so db is false until migrations are applied.
  const { error } = await createAdminClient()
    .from("colleges")
    .select("id", { head: true, count: "exact" })
    .limit(1);

  return ok({ time: new Date().toISOString(), env: integrations, db: !error });
});
