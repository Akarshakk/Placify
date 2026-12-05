import { z } from "zod";
import { AppError, ok, parseBody, withHandler } from "@/lib/api";
import { extractJd, suggestRule } from "@/lib/agents/jd-extractor";
import { audit } from "@/lib/audit";
import { accessibleDrive, getRecruiterContext } from "@/lib/recruiter";
import { createAdminClient } from "@/lib/supabase/admin";

const Body = z.object({ text: z.string().trim().min(50).max(50_000), role: z.string().trim().min(2).max(120).optional() }).strict();

/** Recruiter sends the role's requirements: one LLM extraction → a new jds row for the placement cell (the drive's JD is not replaced). */
export const POST = withHandler(async (req: Request, { params }: RouteContext<"/api/recruiter/drives/[id]/requirements">) => {
  const ctx = await getRecruiterContext();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) throw new AppError(404, "Drive not found");
  const drive = await accessibleDrive(ctx, id);
  const body = await parseBody(req, Body);
  const extracted = await extractJd(body.text, body.role ?? drive.title?.split("–").pop()?.trim() ?? "Role", ctx.userId);
  const { data: jd, error } = await createAdminClient().from("jds").insert({ college_id: drive.college_id, company_id: drive.company_id, role: extracted.role,
    text: body.text, extracted, ctc_lpa: extracted.ctc_lpa }).select("id, role, extracted, ctc_lpa, created_at").single();
  if (error) throw new AppError(500, "Could not save the requirements", error.message);
  await audit({ collegeId: drive.college_id, actorId: ctx.userId, actorType: "user", action: "jd_submitted_by_recruiter", entity: "jds", entityId: jd.id,
    payload: { drive_id: drive.id, skills: extracted.skills.length } });
  return ok({ jd, suggestedRule: suggestRule(extracted), note: "Sent to the placement cell; they decide whether it replaces the drive's JD." }, 201);
});
