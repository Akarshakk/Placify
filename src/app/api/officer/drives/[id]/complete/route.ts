import { AppError, getCollegeContext, ok, withHandler } from "@/lib/api";
import { auditUser } from "@/lib/audit";
import { forgetCollege } from "@/lib/cache";
import { loadDrive } from "@/lib/drives";

/** Close a drive: no more applications or stage changes. */
export const POST = withHandler(async (_req: Request, { params }: RouteContext<"/api/officer/drives/[id]/complete">) => {
  const ctx = await getCollegeContext("officer", "college_admin");
  const drive = await loadDrive(ctx, (await params).id);
  if (drive.status === "completed") throw new AppError(409, "Drive is already completed");
  const { error } = await ctx.db.from("drives").update({ status: "completed" }).eq("id", drive.id);
  if (error) throw new AppError(500, "Could not complete drive", error.message);
  await auditUser(ctx, "drive_completed", "drives", drive.id, { previous: drive.status });
  forgetCollege(ctx.collegeId);
  return ok({ id: drive.id, status: "completed" });
});
