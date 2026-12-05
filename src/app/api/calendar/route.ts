import { z } from "zod";
import { getAuthContext, ok, withHandler } from "@/lib/api";
import { calendar } from "@/lib/invites";
import { createAdminClient } from "@/lib/supabase/admin";

const Query = z.object({ from: z.iso.date(), to: z.iso.date() }).strict()
  .refine((q) => q.from <= q.to && (Date.parse(q.to) - Date.parse(q.from)) / 86_400_000 <= 366, { message: "from must be <= to, at most a year apart" });

/**
 * Events between from and to (YYYY-MM-DD, IST days): drives + dated rounds, workshops, invite-held slots, holidays.
 * officer/college_admin/dept_coord = own college; recruiter = own company's drives they have access to;
 * student = drives they applied to + their batch's workshops.
 */
export const GET = withHandler(async (req: Request) => {
  const ctx = await getAuthContext();
  const q = Query.parse(Object.fromEntries(new URL(req.url).searchParams));
  let companyId: string | undefined;
  if (ctx.role === "recruiter") companyId = (await createAdminClient().from("recruiters").select("company_id").eq("id", ctx.userId).maybeSingle()).data?.company_id ?? "00000000-0000-0000-0000-000000000000";
  return ok({ from: q.from, to: q.to, events: await calendar(ctx, q.from, q.to, companyId) });
});
