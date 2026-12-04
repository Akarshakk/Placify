import { getCollegeContext, ok, withHandler } from "@/lib/api";
import { generatePath, getPath } from "@/lib/learning-path";
import { resolveRole } from "@/lib/student-role";

/** Rebuild my path from my latest mock + current gaps (?role, default target role); the old one is archived. */
export const POST = withHandler(async (req: Request) => {
  const ctx = await getCollegeContext("student");
  const role = await resolveRole(req, ctx);
  await generatePath(ctx.userId, role, { id: ctx.userId, type: "user" });
  return ok(await getPath(ctx.userId, role), 201);
});
