import { z } from "zod";
import { AppError, getAuthContext, ok, parseBody, withHandler } from "@/lib/api";

const Body = z.object({ read: z.boolean().default(true) });

/** Mark one of my notifications read/unread. Only the `read` column is updatable (column grant). */
export const PATCH = withHandler(async (req: Request, { params }: RouteContext<"/api/me/notifications/[id]">) => {
  const id = z.uuid().parse((await params).id);
  const { read } = await parseBody(req, Body);
  const ctx = await getAuthContext();
  const { data, error } = await ctx.db.from("notifications").update({ read }).eq("id", id).eq("user_id", ctx.userId)
    .select("id, title, read").maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new AppError(404, "Notification not found");
  return ok(data);
});
