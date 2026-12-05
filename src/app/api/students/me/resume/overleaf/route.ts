import { getCollegeContext, withHandler } from "@/lib/api";
import { resumeTex } from "@/lib/resume";
import { resumeOpts } from "@/lib/resume-query";
import { limitBucket } from "@/lib/accounts";

const attr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** A tiny page that auto-submits my LaTeX resume to Overleaf (POST https://www.overleaf.com/docs, encoded_snip = URL-encoded LaTeX). */
export const GET = withHandler(async (req: Request) => {
  const ctx = await getCollegeContext("student");
  await limitBucket("resume", ctx.userId);
  const tex = await resumeTex(ctx, resumeOpts(req));
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>Opening your resume in Overleaf…</title></head>
<body>
<form id="overleaf" method="post" action="https://www.overleaf.com/docs">
<input type="hidden" name="encoded_snip" value="${attr(encodeURIComponent(tex))}">
<input type="hidden" name="snip_name" value="resume.tex">
<p>Opening your resume in Overleaf… <button type="submit">Open in Overleaf</button></p>
</form>
<script>document.getElementById("overleaf").submit();</script>
</body></html>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
});
