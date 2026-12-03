import { z } from "zod";
import { AppError, getCollegeContext, ok, parseBody, withHandler } from "@/lib/api";
import { deleteSource, getOwnSource, grantSource, revokeSource, SOURCE_TYPES } from "@/lib/sources";

const Body = z.object({ consent_on: z.boolean() });

async function load(params: Promise<{ type: string }>) {
  const type = z.enum(SOURCE_TYPES).parse((await params).type);
  const ctx = await getCollegeContext("student");
  const source = await getOwnSource(ctx, type);
  if (!source) throw new AppError(404, `No ${type} source connected`);
  return { ctx, source };
}

/** Toggle consent. OFF deletes that source's evidence and downgrades skills left without evidence. */
export const PATCH = withHandler(async (req: Request, { params }: RouteContext<"/api/students/me/sources/[type]">) => {
  const { consent_on } = await parseBody(req, Body);
  const { ctx, source } = await load(params);
  return ok(consent_on ? await grantSource(ctx, source) : await revokeSource(ctx, source));
});

/** Disconnect: as OFF, plus delete the source row and unlink the GitHub/LinkedIn identity. */
export const DELETE = withHandler(async (_req: Request, { params }: RouteContext<"/api/students/me/sources/[type]">) => {
  const { ctx, source } = await load(params);
  return ok(await deleteSource(ctx, source));
});
