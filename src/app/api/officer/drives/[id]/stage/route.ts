import { z } from "zod";
import { AppError, getCollegeContext, ok, parseBody, withHandler } from "@/lib/api";
import { auditUser } from "@/lib/audit";
import { loadDrive } from "@/lib/drives";
import { notify } from "@/lib/notify";

const Body = z.object({ application_ids: z.array(z.uuid()).min(1).max(1000), stage: z.enum(["test", "interview", "rejected"]) });
const MESSAGE = { test: "You've moved to the test round", interview: "You've moved to the interview round", rejected: "Update on your application" };

/** Human round progression. Withdrawn applications and offers are left alone (reported as skipped). */
export const POST = withHandler(async (req: Request, { params }: RouteContext<"/api/officer/drives/[id]/stage">) => {
  const ctx = await getCollegeContext("officer", "college_admin");
  const { application_ids, stage } = await parseBody(req, Body);
  const drive = await loadDrive(ctx, (await params).id);
  if (drive.status === "completed") throw new AppError(409, "Drive is completed");
  const { data, error } = await ctx.db.from("applications").update({ stage }).eq("drive_id", drive.id).in("id", application_ids)
    .not("stage", "in", "(withdrawn,offer)").select("id, student_id");
  if (error) throw new AppError(500, "Could not update stages", error.message);
  await notify(data.map((a) => a.student_id as string), { title: MESSAGE[stage],
    body: stage === "rejected" ? `You were not selected to continue in ${drive.title}. Keep building proof; more drives are coming.` : `${drive.title}: check the schedule.`,
    link: "/drives", email: stage === "rejected" ? undefined : { template: "reminder", drive: drive.title ?? "your drive" } }); // rejections stay in-app
  await auditUser(ctx, "applications_staged", "drives", drive.id, { stage, updated: data.length, skipped: application_ids.length - data.length });
  return ok({ stage, updated: data.length, skipped: application_ids.filter((id) => !data.some((a) => a.id === id)) });
});
