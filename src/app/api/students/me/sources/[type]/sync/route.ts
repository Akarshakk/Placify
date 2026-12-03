import { z } from "zod";
import { getCollegeContext, ok, withHandler } from "@/lib/api";
import { syncSource } from "@/lib/connectors/sync";
import { SOURCE_TYPES } from "@/lib/sources";

/** Sync one source now (409 if consent is off). */
export const POST = withHandler(async (_req: Request, { params }: RouteContext<"/api/students/me/sources/[type]/sync">) => {
  const type = z.enum(SOURCE_TYPES).parse((await params).type);
  const ctx = await getCollegeContext("student");
  return ok(await syncSource(ctx.userId, type));
});
