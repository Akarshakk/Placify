// Placement reports: outcomes per graduating batch and branch (NAAC 5.2.x, NIRF GO), the current season's funnel,
// mock averages and a skill × branch heatmap. Pure functions over plain rows; loaders live in src/lib/reports.ts.

export type OutcomeRow = { batch: number | null; branch: string | null; outcome: string | null; ctc_lpa: number | string | null };

export type OutcomeStats = {
  outgoing: number;
  placed: number;
  higherStudies: number;
  competitiveExam: number;
  entrepreneur: number;
  unplaced: number;
  /** No outcome recorded yet (the current season). */
  undecided: number;
  placedPct: number;
  /** Placed + higher studies + competitive exams + entrepreneurs, as a share of outgoing (NIRF GPH-style). */
  progressionPct: number;
  medianCtc: number | null;
  maxCtc: number | null;
};

const pct = (n: number, d: number) => (d ? Math.round((1000 * n) / d) / 10 : 0);
const round1 = (n: number) => Math.round(n * 10) / 10;

export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return round1(s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2);
}

export function outcomeStats(rows: OutcomeRow[]): OutcomeStats {
  const count = (o: string) => rows.filter((r) => r.outcome === o).length;
  const placed = count("placed");
  const higherStudies = count("higher_studies");
  const competitiveExam = count("competitive_exam");
  const entrepreneur = count("entrepreneur");
  const ctcs = rows.filter((r) => r.outcome === "placed" && r.ctc_lpa !== null && Number(r.ctc_lpa) > 0).map((r) => Number(r.ctc_lpa));
  return {
    outgoing: rows.length,
    placed,
    higherStudies,
    competitiveExam,
    entrepreneur,
    unplaced: count("unplaced"),
    undecided: rows.filter((r) => !r.outcome).length,
    placedPct: pct(placed, rows.length),
    progressionPct: pct(placed + higherStudies + competitiveExam + entrepreneur, rows.length),
    medianCtc: median(ctcs),
    maxCtc: ctcs.length ? round1(Math.max(...ctcs)) : null,
  };
}

export type BatchOutcomes = OutcomeStats & { batch: number; branches: (OutcomeStats & { branch: string })[] };

/** One entry per batch, newest first, each with a per-branch breakdown (branches in a fixed order). */
export function outcomesByBatch(rows: OutcomeRow[], batches: number[]): BatchOutcomes[] {
  const branches = [...new Set(rows.map((r) => r.branch).filter((b): b is string => !!b))].sort();
  return [...batches]
    .sort((a, b) => b - a)
    .map((batch) => {
      const inBatch = rows.filter((r) => r.batch === batch);
      return {
        batch,
        ...outcomeStats(inBatch),
        branches: branches.map((branch) => ({ branch, ...outcomeStats(inBatch.filter((r) => r.branch === branch)) })).filter((b) => b.outgoing > 0),
      };
    });
}

export type AppRow = { stage: string; stage_history: { stage: string; at?: string | null }[] | null; created_at: string };
const SHORTLISTED = new Set(["shortlisted", "test", "interview", "offer"]);

/** Applications → how many got shortlisted / an offer, and the median days from applying to a shortlist. */
export function funnel(apps: AppRow[]) {
  const live = apps.filter((a) => a.stage !== "withdrawn");
  const reached = (a: AppRow, set: Set<string>) => set.has(a.stage) || (a.stage_history ?? []).some((h) => set.has(h.stage));
  const short = live.filter((a) => reached(a, SHORTLISTED));
  const offered = live.filter((a) => reached(a, new Set(["offer"])));
  const days = short
    .map((a) => {
      const at = (a.stage_history ?? []).find((h) => SHORTLISTED.has(h.stage))?.at;
      return at ? (Date.parse(at) - Date.parse(a.created_at)) / 86_400_000 : null;
    })
    .filter((d): d is number => d !== null && d >= 0);
  return {
    applied: live.length,
    shortlisted: short.length,
    offered: offered.length,
    shortlistRate: pct(short.length, live.length),
    shortlistToOffer: pct(offered.length, short.length),
    medianDaysToShortlist: median(days),
  };
}

export type MockRow = {
  student_id: string;
  aptitude_score: number | null;
  aptitude_max: number | null;
  coding_score: number | null;
  coding_max: number | null;
  interview_score: number | null;
  interview_max: number | null;
  completed_at: string | null;
};

/** Average % per round, plus first-vs-latest attempt for students who took the mock drive more than once. */
export function mockSummary(rows: MockRow[]) {
  const roundPct = (r: MockRow, k: "aptitude" | "coding" | "interview") => {
    const max = r[`${k}_max`];
    return max ? (100 * (r[`${k}_score`] ?? 0)) / max : null;
  };
  const avg = (xs: (number | null)[]) => {
    const v = xs.filter((x): x is number => x !== null);
    return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null;
  };
  const total = (r: MockRow) => avg([roundPct(r, "aptitude"), roundPct(r, "coding"), roundPct(r, "interview")]);
  const byStudent = new Map<string, MockRow[]>();
  for (const r of rows) byStudent.set(r.student_id, [...(byStudent.get(r.student_id) ?? []), r]);
  const repeat = [...byStudent.values()]
    .filter((xs) => xs.length >= 2)
    .map((xs) => xs.sort((a, b) => (a.completed_at ?? "").localeCompare(b.completed_at ?? "")));
  return {
    attempts: rows.length,
    students: byStudent.size,
    aptitude: avg(rows.map((r) => roundPct(r, "aptitude"))),
    coding: avg(rows.map((r) => roundPct(r, "coding"))),
    interview: avg(rows.map((r) => roundPct(r, "interview"))),
    retakers: repeat.length,
    firstAvg: avg(repeat.map((xs) => total(xs[0]))),
    latestAvg: avg(repeat.map((xs) => total(xs[xs.length - 1]))),
  };
}

/**
 * Skill × branch heatmap: % of each branch's students with the skill Verified, for the given skills.
 * `verified` maps branch → slug → count; `size` maps branch → students in the cohort.
 */
export function heatmap(skills: { slug: string; name: string; demandPct: number }[], size: Map<string, number>, verified: Map<string, Map<string, number>>) {
  const branches = [...size.keys()].sort();
  return {
    branches: branches.map((b) => ({ branch: b, students: size.get(b)! })),
    rows: skills.map((s) => ({
      ...s,
      cells: branches.map((b) => pct(verified.get(b)?.get(s.slug) ?? 0, size.get(b)!)),
      overall: pct(
        branches.reduce((n, b) => n + (verified.get(b)?.get(s.slug) ?? 0), 0),
        branches.reduce((n, b) => n + size.get(b)!, 0),
      ),
    })),
  };
}

// ---------- Phase 15: heatmap matrix + mock insights ----------

export type HeatmapCell = { skill_slug: string; skill_name: string; demand_pct: number | string; demand_rank: number; branch: string; students: number; verified: number; pct: number | string };

/** fn_heatmap rows → { branches, skills[{cells}] } plus the biggest gaps (JD demand minus % verified), worst first. */
export function heatmapMatrix(rows: HeatmapCell[], topGaps = 8) {
  const branches = [...new Map(rows.map((r) => [r.branch, r.students])).entries()].sort((a, b) => a[0].localeCompare(b[0]));
  const bySkill = new Map<string, HeatmapCell[]>();
  for (const r of rows) bySkill.set(r.skill_slug, [...(bySkill.get(r.skill_slug) ?? []), r]);
  const skills = [...bySkill.values()]
    .map((cells) => ({
      slug: cells[0].skill_slug,
      name: cells[0].skill_name,
      demand_pct: Number(cells[0].demand_pct),
      rank: cells[0].demand_rank,
      cells: branches.map(([b]) => {
        const c = cells.find((x) => x.branch === b);
        return c ? Number(c.pct) : 0;
      }),
    }))
    .sort((a, b) => a.rank - b.rank);
  const gaps = rows
    .map((r) => ({ skill: r.skill_name, slug: r.skill_slug, branch: r.branch, pct: Number(r.pct), demand_pct: Number(r.demand_pct), gap: round1(Number(r.demand_pct) - Number(r.pct)) }))
    .filter((g) => g.gap > 0)
    .sort((a, b) => b.gap - a.gap || a.slug.localeCompare(b.slug))
    .slice(0, topGaps);
  return { branches: branches.map(([branch, students]) => ({ branch, students })), skills, gaps };
}

export type MockRowWithTopics = MockRow & { weak_topics: string[] | null; student: { id: string; full_name: string; roll_no: string | null; branch: string | null } };

/** Weak topics across attempts, students whose latest attempt is under `helpBelow`%, and each retaker's first vs latest. */
export function mockInsights(rows: MockRowWithTopics[], helpBelow = 50) {
  const pctOf = (r: MockRow) => {
    const parts = (["aptitude", "coding", "interview"] as const).map((k) => (r[`${k}_max`] ? (100 * (r[`${k}_score`] ?? 0)) / r[`${k}_max`]! : null)).filter((x): x is number => x !== null);
    return parts.length ? Math.round(parts.reduce((a, b) => a + b, 0) / parts.length) : null;
  };
  const topics = new Map<string, number>();
  for (const r of rows) for (const t of r.weak_topics ?? []) topics.set(t, (topics.get(t) ?? 0) + 1);
  const byStudent = new Map<string, MockRowWithTopics[]>();
  for (const r of rows) byStudent.set(r.student_id, [...(byStudent.get(r.student_id) ?? []), r]);
  const sorted = [...byStudent.values()].map((xs) => [...xs].sort((a, b) => (a.completed_at ?? "").localeCompare(b.completed_at ?? "")));
  return {
    topWeakTopics: [...topics].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 10).map(([topic, attempts]) => ({ topic, attempts })),
    needingHelp: sorted
      .map((xs) => ({ latest: xs[xs.length - 1], pct: pctOf(xs[xs.length - 1]) }))
      .filter((x) => x.pct !== null && x.pct < helpBelow)
      .sort((a, b) => a.pct! - b.pct!)
      .map(({ latest, pct }) => ({ ...latest.student, latest_pct: pct, weak_topics: latest.weak_topics ?? [] })),
    beforeAfter: sorted
      .filter((xs) => xs.length >= 2)
      .map((xs) => ({ ...xs[0].student, attempts: xs.length, first_pct: pctOf(xs[0]), latest_pct: pctOf(xs[xs.length - 1]) })),
  };
}
