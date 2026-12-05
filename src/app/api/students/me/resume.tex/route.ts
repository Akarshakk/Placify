import { getCollegeContext, withHandler } from "@/lib/api";
import { resumeTex } from "@/lib/resume";
import { resumeOpts } from "@/lib/resume-query";
import { limitBucket } from "@/lib/accounts";

/** My resume as LaTeX source (one page, standard packages). Same options as resume.pdf. */
export const GET = withHandler(async (req: Request) => {
  const ctx = await getCollegeContext("student");
  await limitBucket("resume", ctx.userId);
  return new Response(await resumeTex(ctx, resumeOpts(req)), {
    headers: { "Content-Type": "application/x-tex; charset=utf-8", "Content-Disposition": 'attachment; filename="resume.tex"', "Cache-Control": "no-store" },
  });
});
