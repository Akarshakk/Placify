import { ok, withHandler } from "@/lib/api";
import { clientIp, limit } from "@/lib/accounts";
import { InviteToken, publicInvite } from "@/lib/invites";

/** No auth (the token is the credential). Marks the invite clicked once; returns college, company, roles hint and clash-free weekdays for 10 weeks. 60/10 min per IP. */
export const GET = withHandler(async (req: Request, { params }: RouteContext<"/api/public/invites/[token]">) => {
  await limit(`invite:${clientIp(req)}`, 60, 600);
  return ok(await publicInvite(InviteToken.parse((await params).token)));
});
