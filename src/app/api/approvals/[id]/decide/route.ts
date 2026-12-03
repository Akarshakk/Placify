import { z } from "zod";
import { getCollegeContext, ok, parseBody, withHandler } from "@/lib/api";
import { approvalExecutors, decideAction } from "@/lib/approvals";

const Body = z.object({
  decision: z.enum(["approved", "rejected", "overridden"]),
  note: z.string().trim().max(1000).optional(),
});

/** Decide a pending approval; approved/overridden proposals run their registered executor, if any. */
export const POST = withHandler(async (req: Request, { params }: RouteContext<"/api/approvals/[id]/decide">) => {
  const id = z.uuid().parse((await params).id);
  const { decision, note } = await parseBody(req, Body);
  const ctx = await getCollegeContext("officer", "college_admin");
  const approval = await decideAction(id, decision, note ?? null, ctx);

  const executor = decision === "rejected" ? undefined : approvalExecutors[approval.type];
  const result = executor ? await executor(approval, ctx) : undefined;
  return ok({ approval, executed: !!executor, result });
});
