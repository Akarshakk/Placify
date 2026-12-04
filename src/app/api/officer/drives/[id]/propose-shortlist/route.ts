import { z } from "zod";
import { getCollegeContext, ok, withHandler } from "@/lib/api";
import { proposeShortlist } from "@/lib/agents/shortlist";
import { loadDrive } from "@/lib/drives";

const Body = z.object({ count: z.number().int().min(1).max(500).optional(), minScore: z.number().min(0).max(100).optional() });

/** Shortlisting agent: ranks applicants by match score and creates ONE pending 'shortlist' approval. */
export const POST = withHandler(async (req: Request, { params }: RouteContext<"/api/officer/drives/[id]/propose-shortlist">) => {
  const ctx = await getCollegeContext("officer", "college_admin");
  const opts = Body.parse(await req.json().catch(() => ({})));
  const drive = await loadDrive(ctx, (await params).id);
  return ok(await proposeShortlist(ctx, drive.id, opts), 201);
});
