import { z } from "zod";
import { AppError, getCollegeContext, ok, parseBody, withHandler } from "@/lib/api";
import { auditUser } from "@/lib/audit";

const Body = z.object({ granted: z.boolean() });

/** Allow / stop a company (and its approved recruiters) seeing my profile. RLS-bound write. */
export const PUT = withHandler(async (req: Request, { params }: RouteContext<"/api/students/me/share-consents/[companyId]">) => {
  const companyId = z.uuid().parse((await params).companyId);
  const { granted } = await parseBody(req, Body);
  const ctx = await getCollegeContext("student");

  const { data: company } = await ctx.db.from("companies").select("id, name").eq("id", companyId).maybeSingle();
  if (!company) throw new AppError(404, "Company not found");

  const { data, error } = await ctx.db.from("share_consents")
    .upsert({ college_id: ctx.collegeId, student_id: ctx.userId, company_id: companyId, granted, updated_at: new Date().toISOString() },
      { onConflict: "student_id,company_id" })
    .select("company_id, granted, updated_at").single();
  if (error) throw new AppError(400, "Could not save consent", error.message);
  await auditUser(ctx, granted ? "share_consent_granted" : "share_consent_revoked", "share_consents", companyId, { company: company.name });
  return ok({ ...data, company: company.name });
});
