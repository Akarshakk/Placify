import { AppError, getCollegeContext, ok, withHandler } from "@/lib/api";
import { auditUser } from "@/lib/audit";
import { loadDrive } from "@/lib/drives";
import { evaluateDrive, PUBLISHED } from "@/lib/eligibility";
import { notify } from "@/lib/notify";

/** Publish: needs an active rule; evaluates it if not done yet, then notifies the currently-eligible students. */
export const POST = withHandler(async (_req: Request, { params }: RouteContext<"/api/officer/drives/[id]/publish">) => {
  const ctx = await getCollegeContext("officer", "college_admin");
  const drive = await loadDrive(ctx, (await params).id);
  if (PUBLISHED.includes(drive.status ?? "")) throw new AppError(409, "Drive is already published");
  if (drive.status === "completed") throw new AppError(409, "Drive is completed");
  if (!drive.active_rule_id) throw new AppError(409, "Add an eligibility rule before publishing");

  const { count } = await ctx.db.from("eligibility_decisions").select("id", { count: "exact", head: true }).eq("rule_id", drive.active_rule_id);
  const evaluation = count ? null : await evaluateDrive(ctx.db, ctx.collegeId, drive.id, ctx.userId);
  const { error } = await ctx.db.from("drives").update({ status: "published" }).eq("id", drive.id);
  if (error) throw new AppError(500, "Could not publish", error.message);

  const { data: decisions } = await ctx.db.from("eligibility_decisions").select("student_id, eligible").eq("drive_id", drive.id).order("created_at");
  const latest = new Map((decisions ?? []).map((d) => [d.student_id as string, d.eligible as boolean]));
  const eligible = [...latest].filter(([, e]) => e).map(([id]) => id);
  await notify(eligible, { title: "New drive open for you", body: `${drive.title} is open and you are eligible. Apply from your drives page.`, link: `/drives/${drive.id}` });
  await auditUser(ctx, "drive_published", "drives", drive.id, { notified: eligible.length, evaluated: !!evaluation });
  return ok({ id: drive.id, status: "published", notified: eligible.length, evaluation });
});
