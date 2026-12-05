import { z } from "zod";
import { AppError, getCollegeContext, ok, parseBody, withHandler } from "@/lib/api";
import { createAccount, profileByEmail } from "@/lib/accounts";
import { auditUser } from "@/lib/audit";
import { linkMail, sendMail } from "@/lib/mail";
import { env } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";

const Body = z.object({ email: z.email().max(200), company_id: z.uuid(), drive_ids: z.array(z.uuid()).max(50).default([]),
  full_name: z.string().trim().min(2).max(100).optional() }).strict();

/**
 * Invite a recruiter of one of my college's companies and grant access to some of its drives.
 * An existing recruiter of the same company just gets the extra drives; any other existing account is a 409.
 */
export const POST = withHandler(async (req: Request) => {
  const ctx = await getCollegeContext("officer", "college_admin");
  const body = await parseBody(req, Body);
  const { data: company } = await ctx.db.from("companies").select("id, name").eq("id", body.company_id).maybeSingle();
  if (!company) throw new AppError(404, "Company not found");
  const drives = body.drive_ids.length
    ? (await ctx.db.from("drives").select("id, title, company_id").in("id", body.drive_ids)).data ?? [] : [];
  if (drives.length !== new Set(body.drive_ids).size || drives.some((d) => d.company_id !== company.id)) throw new AppError(400, "Every drive must be one of this company's drives");

  const admin = createAdminClient();
  const existing = await profileByEmail(body.email);
  let recruiterId: string;
  let link: string | null = null;
  if (existing) {
    const { data: r } = await admin.from("recruiters").select("company_id").eq("id", existing.id).maybeSingle();
    if (existing.role !== "recruiter" || r?.company_id !== company.id) throw new AppError(409, "This email already belongs to another account");
    recruiterId = existing.id;
  } else {
    const acc = await createAccount({ email: body.email, role: "recruiter", collegeId: null, universityId: null, fullName: body.full_name ?? body.email.split("@")[0] });
    const { error } = await admin.from("recruiters").insert({ id: acc.userId, company_id: company.id });
    if (error) { await acc.rollback(); throw new AppError(500, "Could not create the recruiter", error.message); }
    recruiterId = acc.userId;
    link = acc.link;
  }
  if (drives.length) {
    const now = new Date().toISOString();
    const { error } = await admin.from("recruiter_access").upsert(drives.map((d) => ({ college_id: ctx.collegeId, recruiter_id: recruiterId, drive_id: d.id,
      approved_by: ctx.userId, approved_at: now })), { onConflict: "recruiter_id,drive_id" });
    if (error) throw new AppError(500, "Could not grant drive access", error.message);
  }
  await auditUser(ctx, "recruiter_invited", "recruiters", recruiterId, { company_id: company.id, drive_ids: drives.map((d) => d.id), new_account: !existing });
  const titles = drives.map((d) => d.title ?? "a drive").join(", ");
  const mail = await sendMail({ to: body.email.toLowerCase(), collegeId: ctx.collegeId, subject: `Recruiter access for ${company.name} on Placify`,
    html: link
      ? linkMail([`You've been invited as a recruiter for ${company.name}.`, drives.length ? `Drives: ${titles}.` : ""], "Accept the invite and set a password", link)
      : linkMail([`You now have access to more ${company.name} drives: ${titles}.`], "Open Placify", `${env.APP_URL.replace(/\/$/, "")}/recruiter`) });
  return ok({ recruiter_id: recruiterId, created: !existing, company: company.name, drives: drives.map((d) => d.id), mail }, 201);
});
