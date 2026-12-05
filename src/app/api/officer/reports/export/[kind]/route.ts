import { z } from "zod";
import { getCollegeContext, withHandler } from "@/lib/api";
import { finalBatch, naacWorkbook, studentsWorkbook } from "@/lib/reports";
import { limitBucket } from "@/lib/accounts";

const Params = z.object({ kind: z.enum(["naac", "students"]) });
const Query = z.object({ batch: z.coerce.number().int().min(2000).max(2100).optional() });

/** Excel downloads: the NAAC/NIRF workbook, or one batch's students (no gender/category). Each download is audited. */
export const GET = withHandler(async (req: Request, { params }: { params: Promise<{ kind: string }> }) => {
  const ctx = await getCollegeContext("officer", "college_admin");
  await limitBucket("export", ctx.userId);
  const { kind } = Params.parse(await params);
  const { batch } = Query.parse(Object.fromEntries(new URL(req.url).searchParams));
  const b = batch ?? finalBatch();
  const buf = kind === "naac" ? await naacWorkbook(ctx) : await studentsWorkbook(ctx, b);
  const name = kind === "naac" ? `naac-nirf-${new Date().toISOString().slice(0, 10)}.xlsx` : `students-batch-${b}.xlsx`;
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });
});
