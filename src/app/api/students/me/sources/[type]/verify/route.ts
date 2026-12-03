import { z } from "zod";
import { AppError, getCollegeContext, ok, withHandler } from "@/lib/api";
import { BIO_CODE_TYPES, verifyHandle } from "@/lib/sources";

/** Check the live profile for the QSR- code; 422 with what was found if it isn't there. */
export const POST = withHandler(async (_req: Request, { params }: RouteContext<"/api/students/me/sources/[type]/verify">) => {
  const type = z.enum(BIO_CODE_TYPES).parse((await params).type);
  const ctx = await getCollegeContext("student");
  const r = await verifyHandle(ctx, type);
  if (!r.verified) throw new AppError(422, r.reason, "found" in r ? { found: r.found } : undefined);
  return ok(r);
});
