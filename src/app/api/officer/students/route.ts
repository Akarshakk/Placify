import { z } from "zod";
import { AppError, getCollegeContext, ok, withHandler } from "@/lib/api";

const Query = z.object({
  batch: z.coerce.number().int().min(2000).max(2100).optional(), branch: z.string().trim().min(2).max(12).transform((s) => s.toUpperCase()).optional(),
  q: z.string().trim().max(60).transform((s) => s.replace(/[^\p{L}\p{N} .@_-]/gu, "")).optional(),
  page: z.coerce.number().int().min(1).default(1), page_size: z.coerce.number().int().min(1).max(100).default(25),
});

/** Students of my college (dept_coord: own department), filtered by batch / branch / name-or-roll search, paginated. */
export const GET = withHandler(async (req: Request) => {
  const ctx = await getCollegeContext("officer", "college_admin", "dept_coord");
  const p = Query.parse(Object.fromEntries(new URL(req.url).searchParams));
  let query = ctx.db.from("students").select("id, full_name, roll_no, branch, batch, cgpa, active_backlogs, outcome, ctc_lpa, target_role, academics_verified, mentor_id",
    { count: "exact" });
  if (p.batch) query = query.eq("batch", p.batch);
  if (p.branch) query = query.eq("branch", p.branch);
  if (p.q) query = query.or(`full_name.ilike.%${p.q}%,roll_no.ilike.%${p.q}%`);
  const from = (p.page - 1) * p.page_size;
  const { data, count, error } = await query.order("roll_no").order("id").range(from, from + p.page_size - 1);
  if (error) throw new AppError(500, "Could not load students", error.message);
  return ok({ items: data, page: p.page, page_size: p.page_size, total: count ?? 0, pages: Math.ceil((count ?? 0) / p.page_size) });
});
