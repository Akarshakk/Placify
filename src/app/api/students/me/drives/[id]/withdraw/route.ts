import { AppError, getCollegeContext, ok, withHandler } from "@/lib/api";
import { auditUser } from "@/lib/audit";
import { loadDrive } from "@/lib/drives";

/** Withdraw while still in 'applied'; later stages go through the placement office. */
export const POST = withHandler(async (_req: Request, { params }: RouteContext<"/api/students/me/drives/[id]/withdraw">) => {
  const ctx = await getCollegeContext("student");
  const drive = await loadDrive(ctx, (await params).id);
  const { data: app } = await ctx.db.from("applications").select("id, stage").eq("drive_id", drive.id).eq("student_id", ctx.userId).maybeSingle();
  if (!app) throw new AppError(404, "You haven't applied to this drive");
  if (app.stage !== "applied") throw new AppError(409, `Can't withdraw at stage '${app.stage}'; contact the placement office`);
  const { data, error } = await ctx.db.from("applications").update({ stage: "withdrawn" }).eq("id", app.id).select("id, stage").single();
  if (error) throw new AppError(500, "Could not withdraw", error.message);
  await auditUser(ctx, "application_withdrawn", "applications", app.id, { drive_id: drive.id });
  return ok(data);
});
