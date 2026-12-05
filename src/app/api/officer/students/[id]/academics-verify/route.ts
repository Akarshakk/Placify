import { z } from "zod";
import { AppError, getCollegeContext, ok, parseBody, withHandler } from "@/lib/api";
import { auditUser } from "@/lib/audit";
import { notify } from "@/lib/notify";
import { createAdminClient } from "@/lib/supabase/admin";

const Body = z.object({ verified: z.boolean().default(true) }).strict();

/** Mark a student's academics (CGPA, backlogs, 10th/12th) as checked against college records. dept_coord: own department. */
export const PATCH = withHandler(async (req: Request, { params }: RouteContext<"/api/officer/students/[id]/academics-verify">) => {
  const ctx = await getCollegeContext("officer", "college_admin", "dept_coord");
  const body = await parseBody(req, Body);
  const id = (await params).id;
  if (!z.uuid().safeParse(id).success) throw new AppError(404, "Student not found");
  const { data: student } = await ctx.db.from("students").select("id, academics_verified").eq("id", id).maybeSingle(); // RLS: own college / dept
  if (!student) throw new AppError(404, "Student not found");
  const { error } = await createAdminClient().from("students").update({ academics_verified: body.verified }).eq("id", id).eq("college_id", ctx.collegeId);
  if (error) throw new AppError(500, "Could not update the student", error.message);
  await auditUser(ctx, body.verified ? "academics_verified" : "academics_unverified", "students", id, { before: student.academics_verified });
  if (body.verified && !student.academics_verified) {
    await notify([id], { title: "Your academics are checked", body: "The placement office checked your CGPA, backlogs and marks against college records.", link: "/student/profile" });
  }
  return ok({ id, academics_verified: body.verified });
});
