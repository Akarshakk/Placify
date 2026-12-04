import { z } from "zod";
import { AppError, ok, withHandler } from "@/lib/api";
import { getRecruiterContext, studentProfile } from "@/lib/recruiter";

/** A consented student's profile: verified skills with explanations and public evidence links. Logged as a profile view (student sees it on their privacy page). */
export const GET = withHandler(async (_req: Request, { params }: RouteContext<"/api/recruiter/students/[id]">) => {
  const ctx = await getRecruiterContext();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) throw new AppError(404, "Student not found");
  return ok(await studentProfile(ctx, id));
});
