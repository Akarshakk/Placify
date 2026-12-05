import { z } from "zod";
import { AppError, getCollegeContext, ok, parseBody, withHandler } from "@/lib/api";
import { auditUser } from "@/lib/audit";
import { collegeOfficerIds, notify } from "@/lib/notify";
import { createAdminClient } from "@/lib/supabase/admin";

const Body = z.object({ accept: z.boolean() });

/** Accept or decline my offer. Accept → students.outcome 'placed' + ctc_lpa. Service role after an ownership check (students can't read offers via RLS). */
export const POST = withHandler(async (req: Request, { params }: RouteContext<"/api/students/me/offers/[id]/respond">) => {
  const ctx = await getCollegeContext("student");
  const { accept } = await parseBody(req, Body);
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) throw new AppError(404, "Offer not found");
  const db = createAdminClient();
  const { data: offer } = await db.from("offers").select("id, ctc_lpa, accepted, applications!inner(student_id, drive_id, drives(title))").eq("id", id).maybeSingle();
  const app = offer?.applications as unknown as { student_id: string; drive_id: string; drives: { title: string } | null } | undefined;
  if (!offer || app?.student_id !== ctx.userId) throw new AppError(404, "Offer not found");
  if (offer.accepted !== null) throw new AppError(409, `Offer already ${offer.accepted ? "accepted" : "declined"}`);

  const { error } = await db.from("offers").update({ accepted: accept }).eq("id", id).is("accepted", null);
  if (error) throw new AppError(500, "Could not record response", error.message);
  if (accept) {
    const { error: sErr } = await db.from("students").update({ outcome: "placed", ctc_lpa: offer.ctc_lpa }).eq("id", ctx.userId);
    if (sErr) throw new AppError(500, "Could not update placement status", sErr.message);
  }
  await auditUser(ctx, accept ? "offer_accepted" : "offer_declined", "offers", id, { ctc_lpa: offer.ctc_lpa });
  await notify(await collegeOfficerIds(ctx.collegeId), { title: `Offer ${accept ? "accepted" : "declined"}`,
    body: `${ctx.profile.full_name ?? "A student"} ${accept ? "accepted" : "declined"} the ${app.drives?.title ?? ""} offer (₹${offer.ctc_lpa} LPA).`, link: `/officer/drives/${app.drive_id}` });
  return ok({ id, accepted: accept, outcome: accept ? "placed" : null });
});
