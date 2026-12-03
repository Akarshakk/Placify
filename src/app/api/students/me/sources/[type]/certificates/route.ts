import { z } from "zod";
import { getCollegeContext, ok, parseBody, withHandler } from "@/lib/api";
import { addCertificates } from "@/lib/connectors/sync";

const Body = z.object({ urls: z.array(z.url({ protocol: /^https$/ })).min(1).max(20) });

/** Credly badge share URLs or Coursera certificate URLs → badge/cert evidence (ownership by name match). */
export const POST = withHandler(async (req: Request, { params }: RouteContext<"/api/students/me/sources/[type]/certificates">) => {
  const type = z.enum(["credly", "coursera"]).parse((await params).type);
  const { urls } = await parseBody(req, Body);
  const ctx = await getCollegeContext("student");
  return ok(await addCertificates(ctx.userId, ctx.collegeId, type, urls));
});
