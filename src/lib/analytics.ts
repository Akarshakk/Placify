// Phase 15 loaders: KPIs and heatmap (SQL functions, run with the caller's RLS client) and the mock-drive summary.
import { createHash } from "node:crypto";
import { z } from "zod";
import { AppError, type AuthContext } from "@/lib/api";
import { heatmapMatrix, mockInsights, mockSummary, type HeatmapCell, type MockRowWithTopics } from "@/lib/engines/reports";
import { generateJSON } from "@/lib/llm";
import { fetchAll } from "@/lib/placement";
import { finalBatch } from "@/lib/reports";
import { getStaticData } from "@/lib/static-data";

type Ctx = AuthContext & { collegeId: string };

export const KPI_DEFINITIONS = {
  placement_rate: "% of the batch with outcome 'placed'.",
  verified_skill_coverage: "Average, over students, of the % of their target role's skills that are Verified.",
  gap_closure_rate: "Target-role skills moved to Verified in the last 90 days ÷ (those + target-role skills still not Verified).",
  shortlist_to_offer: "% of shortlisted applications (shortlisted or later) that reached an offer.",
  median_days_to_shortlist: "Median days from applying to the first shortlist stage (from stage_history).",
  recruiter_engagement: "(Profile views + recruiter feedback in the last 30 days) per recruiter with access.",
};

const roleSkills = () => Object.fromEntries(getStaticData().roles.map((r) => [r.slug, r.skills.map((s) => s.slug)]));

export async function kpis(ctx: Ctx, batch = finalBatch()) {
  const { data, error } = await ctx.db.rpc("fn_kpis", { p_role_skills: roleSkills() });
  if (error) throw new AppError(500, "Could not compute KPIs", error.message);
  const rows = (data as Record<string, unknown>[]).map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v === null ? null : Number(v)])));
  return { batch, kpis: rows.find((r) => r.batch === batch) ?? null, byBatch: rows, definitions: KPI_DEFINITIONS };
}

const AiSummary = z.object({ insights: z.array(z.string()).length(3), interventions: z.array(z.string()).length(2) });

export async function heatmap(ctx: Ctx, batch = finalBatch(), branch?: string, withSummary = true) {
  const { data, error } = await ctx.db.rpc("fn_heatmap", { p_batch: batch, p_branch: branch });
  if (error) throw new AppError(500, "Could not compute heatmap", error.message);
  const matrix = heatmapMatrix(data as HeatmapCell[]);
  let ai_summary: z.infer<typeof AiSummary> | null = null;
  if (withSummary && matrix.skills.length) {
    // One LLM call per distinct matrix: the cache key is the data's hash, so a reload costs nothing.
    const facts = JSON.stringify({ batch, branches: matrix.branches, skills: matrix.skills.map((s) => [s.name, s.demand_pct, s.cells]), gaps: matrix.gaps });
    ai_summary = await generateJSON({
      rateLimit: { bucket: "llm:heatmap-summary", who: ctx.collegeId },
      system: "You are a placement analyst at an Indian engineering college. Be specific, cite skills, branches and numbers. Plain English, one sentence each.",
      prompt: `Skill heatmap: for each skill [name, % of this college's JDs asking for it, % of each branch's students with it Verified]. Branch order as given.\n${facts}\nReturn 3 insights and 2 concrete interventions (e.g. a workshop for a branch).`,
      schema: AiSummary,
      cacheKey: `heatmap:${createHash("sha256").update(facts).digest("hex")}`,
    }).catch((e: Error) => {
      console.warn(`[heatmap] ai summary skipped: ${e.message}`);
      return null;
    });
  }
  return { batch, branch: branch ?? null, ...matrix, ai_summary };
}

export async function mockSummaryFor(ctx: Ctx, batch?: number) {
  const rows = await fetchAll<Omit<MockRowWithTopics, "student"> & { students: MockRowWithTopics["student"] }>((a, b) => {
    let q = ctx.db
      .from("mock_attempts")
      .select("student_id, aptitude_score, aptitude_max, coding_score, coding_max, interview_score, interview_max, weak_topics, completed_at, students!inner(id, full_name, roll_no, branch, batch)")
      .eq("status", "completed")
      .order("id");
    if (batch) q = q.eq("students.batch", batch);
    return q.range(a, b).returns<(Omit<MockRowWithTopics, "student"> & { students: MockRowWithTopics["student"] })[]>();
  }).catch((e: Error) => {
    throw new AppError(500, "Could not load mock attempts", e.message);
  });
  const withStudent = rows.map(({ students, ...r }) => ({ ...r, student: { id: students.id, full_name: students.full_name, roll_no: students.roll_no, branch: students.branch } }));
  const s = mockSummary(withStudent);
  return {
    batch: batch ?? null,
    attempts: s.attempts,
    students: s.students,
    avgPerRound: { aptitude: s.aptitude, coding: s.coding, interview: s.interview },
    ...mockInsights(withStudent),
    beforeVsAfter: { retakers: s.retakers, firstAvg: s.firstAvg, latestAvg: s.latestAvg },
  };
}
