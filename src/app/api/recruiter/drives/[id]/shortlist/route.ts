import { z } from "zod";
import { AppError, ok, parseBody, withHandler } from "@/lib/api";
import { proposeAction } from "@/lib/approvals";
import { audit } from "@/lib/audit";
import { accessibleDrive, getRecruiterContext } from "@/lib/recruiter";
import { createAdminClient } from "@/lib/supabase/admin";

const Body = z.object({ student_ids: z.array(z.uuid()).min(1).max(200), note: z.string().trim().max(1000).optional() }).strict();

/**
 * Recruiter proposes a shortlist. Nothing changes until an officer approves it (the Phase 9 shortlist executor moves
 * the applications to 'shortlisted'). Only applicants in 'applied' whose profile the recruiter may see are included.
 */
export const POST = withHandler(async (req: Request, { params }: RouteContext<"/api/recruiter/drives/[id]/shortlist">) => {
  const ctx = await getRecruiterContext();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) throw new AppError(404, "Drive not found");
  const drive = await accessibleDrive(ctx, id);
  const body = await parseBody(req, Body);
  const ids = [...new Set(body.student_ids)];
  const [visible, apps] = await Promise.all([
    ctx.db.from("students").select("id, full_name").in("id", ids),
    createAdminClient().from("applications").select("student_id").eq("drive_id", drive.id).eq("stage", "applied").in("student_id", ids),
  ]);
  if (visible.error || apps.error) throw new AppError(500, "Could not check applicants", (visible.error ?? apps.error)!.message);
  const applied = new Set((apps.data ?? []).map((a) => a.student_id as string));
  const students = visible.data.filter((s) => applied.has(s.id as string));
  if (!students.length) throw new AppError(400, "None of these students is an applicant (stage 'applied') you can see on this drive");
  const approval = await proposeAction({ collegeId: drive.college_id, type: "shortlist", proposedBy: `recruiter:${ctx.userId}`, payload: {
    drive_id: drive.id, drive: drive.title, method: "selected by the recruiter", note: body.note ?? null,
    students: students.map((s) => ({ id: s.id, name: s.full_name, reasons: body.note ? [`Recruiter: ${body.note}`] : ["Selected by the recruiter"] })),
  } });
  await audit({ collegeId: drive.college_id, actorId: ctx.userId, actorType: "user", action: "shortlist_proposed", entity: "drives", entityId: drive.id,
    payload: { approval_id: approval.id, proposed: students.length, skipped: ids.length - students.length } });
  return ok({ approval_id: approval.id, status: approval.status, proposed: students.map((s) => s.id), skipped: ids.filter((x) => !students.some((s) => s.id === x)) }, 201);
});
