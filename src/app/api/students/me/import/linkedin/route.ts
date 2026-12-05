import { getCollegeContext, ok, parseUpload, withHandler } from "@/lib/api";
import { fileHash, parseLinkedinPdf, parseLinkedinZip } from "@/lib/connectors/documents";
import { importDocument } from "@/lib/connectors/sync";

/** LinkedIn data-export ZIP or "Save to PDF" profile → claimed skills only. */
export const POST = withHandler(async (req: Request) => {
  const ctx = await getCollegeContext("student");
  const up = await parseUpload(req, ["zip", "pdf"], 20 * 1024 * 1024);
  const parsed = up.kind === "zip" ? await parseLinkedinZip(up.bytes) : await parseLinkedinPdf(up.bytes, ctx.userId);
  const result = await importDocument(ctx.userId, ctx.collegeId, "linkedin", parsed, { fileName: up.name, fileHash: fileHash(up.bytes), format: up.kind });
  return ok({ ...result, parsed });
});
