import { z } from "zod";
import { getCollegeContext, ok, withHandler } from "@/lib/api";
import { startMock } from "@/lib/mock";
import { resolveRole } from "@/lib/student-role";

const Body = z.object({ role: z.string().optional() });

/** Start a Mock Drive for a role (default: my target role). Returns student-safe questions only. */
export const POST = withHandler(async (req: Request) => {
  const ctx = await getCollegeContext("student");
  const { role } = Body.parse(await req.json().catch(() => ({})));
  return ok(await startMock(ctx, role ?? (await resolveRole(req, ctx))), 201);
});
