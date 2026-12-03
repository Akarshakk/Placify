import { getAuthContext, ok, withHandler } from "@/lib/api";

/** Latest 50 notifications of the signed-in user (RLS: own rows only). */
export const GET = withHandler(async () => {
  const ctx = await getAuthContext();
  const { data, error } = await ctx.db.from("notifications").select("id, title, body, link, read, created_at")
    .eq("user_id", ctx.userId).order("created_at", { ascending: false }).limit(50);
  if (error) throw new Error(error.message);
  return ok(data);
});
