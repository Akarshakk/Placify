import { z } from "zod";
import { AppError, getAuthContext, ok, parseBody, requireRole, withHandler } from "@/lib/api";
import { audit } from "@/lib/audit";
import { createAdminClient } from "@/lib/supabase/admin";

const Body = z.object({ round: z.string().trim().min(2).max(80), rating: z.number().int().min(1).max(5), comment: z.string().trim().max(2000).optional() });

/** Recruiter rates a candidate's round. Only for drives the recruiter has approved access to (else 404). */
export const POST = withHandler(async (req: Request, { params }: RouteContext<"/api/recruiter/applications/[id]/feedback">) => {
  const ctx = await getAuthContext();
  requireRole(ctx, "recruiter");
  const body = await parseBody(req, Body);
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) throw new AppError(404, "Application not found");
  const db = createAdminClient();
  const { data: app } = await db.from("applications").select("id, college_id, drive_id").eq("id", id).maybeSingle();
  const { data: access } = app
    ? await db.from("recruiter_access").select("id").eq("recruiter_id", ctx.userId).eq("drive_id", app.drive_id).not("approved_at", "is", null).maybeSingle()
    : { data: null };
  if (!app || !access) throw new AppError(404, "Application not found");
  const { data, error } = await db.from("recruiter_feedback").insert({ college_id: app.college_id, application_id: id, recruiter_id: ctx.userId,
    round: body.round, rating: body.rating, comment: body.comment ?? null }).select("id, round, rating, comment, created_at").single();
  if (error) throw new AppError(500, "Could not save feedback", error.message);
  await audit({ collegeId: app.college_id, actorId: ctx.userId, actorType: "user", action: "recruiter_feedback", entity: "applications", entityId: id,
    payload: { feedback_id: data.id, round: body.round, rating: body.rating } });
  return ok(data, 201);
});
