import { z } from "zod";
import { AppError, getCollegeContext, ok, parseBody, withHandler } from "@/lib/api";
import { decideAction } from "@/lib/approvals";
import { approvalExecutors } from "@/lib/executors";

const Body = z.object({
  decision: z.enum(["approved", "rejected", "overridden"]),
  note: z.string().trim().max(1000).optional(),
  /** Officer edits to the proposal (e.g. a shortlist with students removed); stored with the decision. */
  payloadOverride: z.record(z.string(), z.unknown()).optional(),
});

/** Decide a pending approval; approved/overridden proposals run their registered executor, if any. */
export const POST = withHandler(async (req: Request, { params }: RouteContext<"/api/approvals/[id]/decide">) => {
  const id = z.uuid().parse((await params).id);
  const { decision, note, payloadOverride } = await parseBody(req, Body);
  const ctx = await getCollegeContext("officer", "college_admin");
  if (payloadOverride && decision === "rejected") throw new AppError(400, "payloadOverride only applies to an approval");
  const approval = await decideAction(id, decision, note ?? null, ctx, payloadOverride ?? null);

  const executor = decision === "rejected" ? null : approvalExecutors[approval.type];
  const result = executor ? await executor(approval, ctx) : undefined;
  return ok({ approval, executed: !!executor, result });
});
