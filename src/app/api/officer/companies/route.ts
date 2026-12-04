import { getCollegeContext, ok, withHandler } from "@/lib/api";
import { listCompanies } from "@/lib/officer-views";

/** My college's companies with a history summary: drives (completed / upcoming), last drive, hires, average and max CTC. */
export const GET = withHandler(async () => {
  const ctx = await getCollegeContext("officer", "college_admin", "dept_coord");
  return ok(await listCompanies(ctx));
});
