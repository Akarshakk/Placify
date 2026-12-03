import { z } from "zod";
import { getCollegeContext, ok, parseBody, withHandler } from "@/lib/api";
import { auditUser } from "@/lib/audit";
import { ensureSource } from "@/lib/connectors/sync";
import { BIO_CODE_TYPES, claimHandle } from "@/lib/sources";

const Body = z.object({ handle: z.string().trim().min(1).max(64).regex(/^[A-Za-z0-9_.-]+$/, "letters, digits, _ . - only") });
const Type = z.enum([...BIO_CODE_TYPES, "credly"]);

/**
 * Claim a handle. LeetCode/Codeforces: returns a QSR- code to put on the profile, then call /verify.
 * Credly: just sets the username (ownership = badge recipient name matches yours).
 */
export const POST = withHandler(async (req: Request, { params }: RouteContext<"/api/students/me/sources/[type]/claim">) => {
  const type = Type.parse((await params).type);
  const { handle } = await parseBody(req, Body);
  const ctx = await getCollegeContext("student");
  if (type === "credly") {
    const s = await ensureSource(ctx.userId, ctx.collegeId, "credly", handle);
    await auditUser(ctx, "ownership_claimed", "sources", s.id, { type, handle });
    return ok({ type, handle, code: null, instructions: "Badges count as yours when the badge recipient name matches your name on file." });
  }
  return ok(await claimHandle(ctx, type, handle));
});
