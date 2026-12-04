import { z } from "zod";
import { AppError, getCollegeContext, ok, parseBody, withHandler } from "@/lib/api";
import { auditUser } from "@/lib/audit";
import { createAdminClient } from "@/lib/supabase/admin";

const Body = z.object({ drive_id: z.uuid(), grant: z.boolean() }).strict();

/** Grant or revoke a recruiter's access to one of my college's drives (the recruiter's company must run the drive). Audited. */
export const POST = withHandler(async (req: Request, { params }: RouteContext<"/api/officer/recruiters/[id]/access">) => {
  const ctx = await getCollegeContext("officer", "college_admin");
  const { id } = await params;
  const body = await parseBody(req, Body);
  if (!z.uuid().safeParse(id).success) throw new AppError(404, "Recruiter not found");
  const { data: drive } = await ctx.db.from("drives").select("id, title, company_id").eq("id", body.drive_id).maybeSingle();
  if (!drive) throw new AppError(404, "Drive not found");
  const admin = createAdminClient();
  const { data: rec } = await admin.from("recruiters").select("id, company_id").eq("id", id).maybeSingle();
  if (!rec) throw new AppError(404, "Recruiter not found");
  if (rec.company_id !== drive.company_id) throw new AppError(400, "This recruiter's company does not run that drive");
  const { error } = body.grant
    ? await admin.from("recruiter_access").upsert({ college_id: ctx.collegeId, recruiter_id: id, drive_id: drive.id, approved_by: ctx.userId, approved_at: new Date().toISOString() },
      { onConflict: "recruiter_id,drive_id" })
    : await admin.from("recruiter_access").delete().eq("recruiter_id", id).eq("drive_id", drive.id).eq("college_id", ctx.collegeId);
  if (error) throw new AppError(500, "Could not change access", error.message);
  await auditUser(ctx, body.grant ? "recruiter_access_granted" : "recruiter_access_revoked", "recruiter_access", id, { drive_id: drive.id, drive: drive.title });
  return ok({ recruiter_id: id, drive_id: drive.id, granted: body.grant });
});
