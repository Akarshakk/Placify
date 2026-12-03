import { getCollegeContext, ok, parseUpload, withHandler } from "@/lib/api";
import { fileHash, parseResume } from "@/lib/connectors/documents";
import { importDocument } from "@/lib/connectors/sync";

/**
 * Resume PDF → claimed skills + suggested profile fields. Academics on file are never overwritten:
 * `suggestedProfile` is for the student to review and submit via PUT /api/students/me/profile.
 */
export const POST = withHandler(async (req: Request) => {
  const ctx = await getCollegeContext("student");
  const up = await parseUpload(req, ["pdf"]);
  const parsed = await parseResume(up.bytes);
  const result = await importDocument(ctx.userId, ctx.collegeId, "resume", parsed, { fileName: up.name, fileHash: fileHash(up.bytes), format: "pdf" });
  return ok({ ...result, suggestedProfile: { full_name: parsed.name, email: parsed.email, phone: parsed.phone, education: parsed.education }, parsed });
});
