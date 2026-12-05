import { z } from "zod";
import { AppError, getCollegeContext, ok, parseBody, withHandler } from "@/lib/api";
import { auditUser } from "@/lib/audit";
import { fairnessCheck } from "@/lib/fairness";
import { notify } from "@/lib/notify";

const Body = z.object({ ctc_lpa: z.number().positive().max(200) });

/** Record an offer: offers row + application stage 'offer' + notify the student. */
export const POST = withHandler(async (req: Request, { params }: RouteContext<"/api/officer/applications/[id]/offer">) => {
  const ctx = await getCollegeContext("officer", "college_admin");
  const { ctc_lpa } = await parseBody(req, Body);
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) throw new AppError(404, "Application not found");
  const { data: app } = await ctx.db.from("applications").select("id, stage, student_id, drive_id, drives(title, status)").eq("id", id).maybeSingle();
  if (!app) throw new AppError(404, "Application not found");
  if (["withdrawn", "rejected", "offer"].includes(app.stage)) throw new AppError(409, `Application is ${app.stage}`);
  const drive = app.drives as unknown as { title: string; status: string } | null;
  const { data: offer, error } = await ctx.db.from("offers").insert({ college_id: ctx.collegeId, application_id: id, ctc_lpa }).select("id, ctc_lpa, created_at").single();
  if (error) throw new AppError(500, "Could not record offer", error.message);
  const { error: sErr } = await ctx.db.from("applications").update({ stage: "offer" }).eq("id", id);
  if (sErr) throw new AppError(500, "Could not update stage", sErr.message);
  await notify([app.student_id], { title: "You have an offer!", body: `${drive?.title ?? "A company"} has offered ₹${ctc_lpa} LPA. Accept or decline from your drives page.`,
    link: `/offers/${offer.id}`, email: { template: "offer", drive: drive?.title ?? "a company" } });
  await auditUser(ctx, "offer_made", "applications", id, { offer_id: offer.id, ctc_lpa });
  const fairness = await fairnessCheck(app.drive_id as string).catch((e) => (console.error("[fairness] check failed", e), null));
  return ok({ ...offer, fairness }, 201);
});
