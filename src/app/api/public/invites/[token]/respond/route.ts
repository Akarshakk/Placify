import { AppError, ok, parseBody, withHandler } from "@/lib/api";
import { clientIp, limit } from "@/lib/accounts";
import { InviteToken, Respond, respond } from "@/lib/invites";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * No auth (token). { accept, preferredSlots: 1-3 dates, roles[], headcount, ctcRange, contact, jdText? }. Accept → the
 * scheduler agent proposes the earliest clash-free preferred date as a slot_allocation approval (an officer decides).
 * jdText → one JD extraction into a jds row. 10/10 min per IP.
 */
export const POST = withHandler(async (req: Request, { params }: RouteContext<"/api/public/invites/[token]/respond">) => {
  await limit(`invite-respond:${clientIp(req)}`, 10, 600);
  const token = InviteToken.parse((await params).token);
  const body = await parseBody(req, Respond);
  const { data: inv } = await createAdminClient().from("invites").select("id").eq("token", token).maybeSingle();
  if (!inv) throw new AppError(404, "Invite not found");
  return ok(await respond(inv.id, body, { userId: null }));
});
