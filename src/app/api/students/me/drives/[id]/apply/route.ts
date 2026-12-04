import { AppError, getCollegeContext, ok, withHandler } from "@/lib/api";
import { auditUser } from "@/lib/audit";
import { loadDrive } from "@/lib/drives";
import { PUBLISHED, reasonTexts } from "@/lib/eligibility";
import { storeApplicationResume } from "@/lib/resume";

/**
 * One-click apply. Needs a published drive and my latest decision to be eligible under the drive's ACTIVE
 * rule version (RLS re-checks the latest decision). A withdrawn application is re-opened.
 */
export const POST = withHandler(async (_req: Request, { params }: RouteContext<"/api/students/me/drives/[id]/apply">) => {
  const ctx = await getCollegeContext("student");
  const drive = await loadDrive(ctx, (await params).id);
  if (!PUBLISHED.includes(drive.status ?? "")) throw new AppError(409, "This drive is not open for applications");
  const { data: dec } = await ctx.db.from("eligibility_decisions").select("id, rule_id, rule_version, eligible, failed_clauses")
    .eq("student_id", ctx.userId).eq("drive_id", drive.id).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (!dec || dec.rule_id !== drive.active_rule_id) throw new AppError(403, "Your eligibility for the current rule hasn't been evaluated yet");
  if (!dec.eligible) throw new AppError(403, "You are not eligible for this drive", { reasons: reasonTexts(dec.failed_clauses), decision_id: dec.id });

  const { data: existing } = await ctx.db.from("applications").select("id, stage").eq("drive_id", drive.id).eq("student_id", ctx.userId).maybeSingle();
  if (existing && existing.stage !== "withdrawn") throw new AppError(409, "You have already applied", { stage: existing.stage });
  const { data, error } = existing
    ? await ctx.db.from("applications").update({ stage: "applied" }).eq("id", existing.id).select("id, stage, created_at").single()
    : await ctx.db.from("applications").insert({ college_id: ctx.collegeId, student_id: ctx.userId, drive_id: drive.id, resume_url: null })
      .select("id, stage, created_at").single();
  if (error) throw new AppError(error.code === "23505" ? 409 : 500, error.code === "23505" ? "You have already applied" : "Could not apply", error.message);
  await auditUser(ctx, existing ? "application_reopened" : "application_created", "applications", data.id, { drive_id: drive.id, rule_version: dec.rule_version });
  // Resume PDF tailored to the drive's JD → storage evidence/<uid>/resumes/<application>.pdf. Fail-soft: the application stands without it.
  const resume_url = await storeApplicationResume(ctx, data.id, (drive.jd_id as string | null) ?? null).catch((e: Error) => (console.error(`[apply] resume not stored: ${e.message}`), null));
  return ok({ ...data, resume_url }, existing ? 200 : 201);
});
