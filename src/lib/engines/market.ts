// Industry skill-gap engine (Phase 13). Pure: keyword extraction, monthly demand, blended demand, gap scan.
import { risingBoost } from "@/lib/engines/matching";
import { skillsInText } from "@/lib/engines/taxonomy";

/** Skills mentioned in a posting: whole-phrase taxonomy names/aliases ("Go" never matches "Google"). No LLM. */
// ponytail: one known false friend ("go-to-market" ≠ Go); add more phrases here if imports show them.
export const extractSkills = (text: string) => skillsInText(text.replace(/\bgo[\s-]+to[\s-]+market\b/gi, " "));

/** Postings → share of each month's postings mentioning each skill (percent, 1 decimal). */
export function monthlyDemand(postings: { text: string; month: string }[]) {
  const totals = new Map<string, number>();
  const hits = new Map<string, Map<string, number>>(); // slug → month → count
  for (const p of postings) {
    totals.set(p.month, (totals.get(p.month) ?? 0) + 1);
    for (const slug of new Set(extractSkills(p.text))) {
      const m = hits.get(slug) ?? new Map<string, number>();
      m.set(p.month, (m.get(p.month) ?? 0) + 1);
      hits.set(slug, m);
    }
  }
  const out: { slug: string; month: string; demand_pct: number; postings: number }[] = [];
  for (const [slug, m] of hits) for (const [month, n] of m) out.push({ slug, month, demand_pct: Math.round((1000 * n) / totals.get(month)!) / 10, postings: n });
  return { rows: out, totals };
}

/**
 * demand = 0.5 × this season's JD share + 0.3 × latest Adzuna + 0.2 × latest trend (Kaggle or seed), all in percent.
 * A missing source's weight is redistributed proportionally over the others.
 */
export function blendDemand(p: { jdPct: number | null; adzunaPct: number | null; trendPct: number | null }) {
  const parts = [[0.5, p.jdPct], [0.3, p.adzunaPct], [0.2, p.trendPct]].filter((x): x is [number, number] => x[1] !== null);
  const w = parts.reduce((a, [wt]) => a + wt, 0);
  return w ? Math.round((parts.reduce((a, [wt, v]) => a + wt * v, 0) / w) * 10) / 10 : 0;
}

/** Rising = the last-6-month least-squares growth is at least 10%. */
export const isRising = (series: { month: string; demand_pct: number }[]) => risingBoost(series) >= 0.1;

export type ScanRow = { skill: string; name: string; demandPct: number; supplyPct: number; gap: number; rising: boolean; studentsAffected: number; criticality: number;
  sources: { jdPct: number | null; adzunaPct: number | null; trendPct: number | null } };

/** Per skill: demand vs % of the cohort with it verified; sorted by criticality = gap × demand × studentsAffected. */
export function scan(input: {
  skills: { slug: string; name: string }[]; cohort: number; verified: Map<string, number>;
  jdShare: Map<string, number>; adzuna: Map<string, number>; trends: Map<string, { month: string; demand_pct: number }[]>;
}): ScanRow[] {
  const rows: ScanRow[] = [];
  for (const s of input.skills) {
    const series = input.trends.get(s.slug) ?? [];
    const latest = [...series].sort((a, b) => b.month.localeCompare(a.month))[0];
    const sources = { jdPct: input.jdShare.has(s.slug) ? input.jdShare.get(s.slug)! : null, adzunaPct: input.adzuna.get(s.slug) ?? null, trendPct: latest ? latest.demand_pct : null };
    if (sources.jdPct === null && sources.adzunaPct === null && sources.trendPct === null) continue;
    const demandPct = blendDemand(sources);
    const supplyPct = input.cohort ? Math.round((1000 * (input.verified.get(s.slug) ?? 0)) / input.cohort) / 10 : 0;
    const gap = Math.round((demandPct - supplyPct) * 10) / 10;
    const studentsAffected = input.cohort - (input.verified.get(s.slug) ?? 0);
    rows.push({ skill: s.slug, name: s.name, demandPct, supplyPct, gap, rising: isRising(series), studentsAffected,
      criticality: Math.round(Math.max(0, gap) * demandPct * studentsAffected) / 100, sources });
  }
  return rows.sort((a, b) => b.criticality - a.criticality);
}
