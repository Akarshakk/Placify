import { AppError, getCollegeContext, ok, withHandler } from "@/lib/api";

/** My mock attempts, newest first (scores + weak topics; full report via /:id). */
export const GET = withHandler(async () => {
  const ctx = await getCollegeContext("student");
  const { data, error } = await ctx.db.from("mock_attempts").select("id, role, status, aptitude_score, aptitude_max, coding_score, coding_max, interview_score, interview_max, weak_topics, started_at, completed_at").eq("student_id", ctx.userId).order("created_at", { ascending: false });
  if (error) throw new AppError(500, "Could not load mock attempts", error.message);
  return ok(data);
});
