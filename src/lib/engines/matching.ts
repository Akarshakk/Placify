// Gap analysis and explainable matching (plan §6.3). Pure and deterministic, no LLM.
// Score = weighted % of required skills that are VERIFIED. Claimed/expired add nothing and are listed as "unproven".
import { getStaticData } from "@/lib/static-data";

export type ReqSkill = { slug: string; name: string; weight: number; required: boolean };
export type Requirement = { label: string; roleSlug: string | null; skills: ReqSkill[] };
export type StudentSkill = {
  slug: string; state: "claimed" | "verified" | "expired"; confidence: number | null;
  explanation?: { evidence?: { title: string | null; url: string | null; type: string }[] } | null;
};
export type MatchedSkill = ReqSkill & { confidence: number; topEvidence: { title: string | null; url: string | null; type: string } | null };
export type GapSkill = ReqSkill & { state?: "claimed" | "expired" };
export type Match = { score: number; matched: MatchedSkill[]; unproven: GapSkill[]; missing: GapSkill[]; explanation: string };

const nameOf = () => new Map(getStaticData().skills.map((s) => [s.slug, s.name]));

export function requirementFromRole(roleSlug: string): Requirement {
  const role = getStaticData().roles.find((r) => r.slug === roleSlug);
  if (!role) throw new Error(`Unknown role ${roleSlug}`);
  const names = nameOf();
  return { label: role.name, roleSlug: role.slug,
    skills: role.skills.map((s) => ({ slug: s.slug, name: names.get(s.slug) ?? s.slug, weight: s.weight, required: s.required })) };
}

/** JD `extracted` (seeded or LLM) → requirement. Both store skills as [{slug, weight, required}]. */
export function requirementFromJd(jd: { role: string | null; extracted: unknown }): Requirement {
  const ex = (jd.extracted ?? {}) as { roleSlug?: string | null; skills?: { slug: string; weight: number; required: boolean }[] };
  const names = nameOf();
  return { label: jd.role ?? "Role", roleSlug: ex.roleSlug ?? guessRoleSlug(jd.role ?? ""),
    skills: (ex.skills ?? []).filter((s) => names.has(s.slug)).map((s) => ({ ...s, name: names.get(s.slug)! })) };
}

/** Best-guess roles.json slug for a free-text job title. */
export function guessRoleSlug(title: string): string | null {
  const t = title.toLowerCase();
  const rules: [RegExp, string][] = [
    [/full[\s-]?stack/, "fullstack"], [/front[\s-]?end|ui developer|react developer/, "frontend"], [/back[\s-]?end|api developer/, "backend"],
    [/data scien|machine learning|\bml\b|\bai\b|data engineer/, "data-scientist-ml"], [/data analyst|business analyst|\banalyst\b/, "data-analyst"],
    [/devops|cloud|\bsre\b|site reliability|platform engineer/, "devops-cloud"], [/\bqa\b|quality|test|sdet/, "qa-automation"],
    [/software|developer|engineer|\bsde\b|programmer/, "sde"],
  ];
  return rules.find(([re]) => re.test(t))?.[1] ?? null;
}

const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

export function match(studentSkills: StudentSkill[], req: Requirement): Match {
  const mine = new Map(studentSkills.map((s) => [s.slug, s]));
  const matched: MatchedSkill[] = [];
  const unproven: GapSkill[] = [];
  const missing: GapSkill[] = [];
  for (const r of req.skills) {
    const s = mine.get(r.slug);
    if (s?.state === "verified") {
      const ev = s.explanation?.evidence?.[0];
      matched.push({ ...r, confidence: s.confidence ?? 0, topEvidence: ev ? { title: ev.title, url: ev.url, type: ev.type } : null });
    } else if (s) unproven.push({ ...r, state: s.state });
    else missing.push(r);
  }
  const total = req.skills.reduce((a, s) => a + s.weight, 0);
  const got = matched.reduce((a, s) => a + s.weight, 0);
  const score = total ? Math.round((got / total) * 1000) / 10 : 0;

  const byWeight = (xs: GapSkill[]) => [...xs].sort((a, b) => b.weight - a.weight).map((s) => s.name);
  const parts = [`Matches ${matched.length} of ${req.skills.length} required skills with proof`];
  if (unproven.length) parts.push(`${list(byWeight(unproven).slice(0, 3))}${unproven.length > 3 ? ` and ${unproven.length - 3} more` : ""} ${unproven.length === 1 ? "is" : "are"} unproven`);
  if (missing.length) parts.push(`${list(byWeight(missing).slice(0, 3))}${missing.length > 3 ? ` and ${missing.length - 3} more` : ""} ${missing.length === 1 ? "is" : "are"} missing`);
  return { score, matched, unproven, missing, explanation: parts.join("; ") + "." };
}

/** Relative growth of a demand series over its last 6 points (least-squares fit), clamped to 0..0.5. */
export function risingBoost(series: { month: string; demand_pct: number }[]): number {
  const pts = [...series].sort((a, b) => a.month.localeCompare(b.month)).slice(-6);
  if (pts.length < 3) return 0;
  const n = pts.length;
  const xm = (n - 1) / 2;
  const ym = pts.reduce((a, p) => a + p.demand_pct, 0) / n;
  const slope = pts.reduce((a, p, i) => a + (i - xm) * (p.demand_pct - ym), 0) / pts.reduce((a, _p, i) => a + (i - xm) ** 2, 0);
  const first = ym - slope * xm;
  if (first <= 0) return 0;
  return Math.round(Math.min(0.5, Math.max(0, (slope * (n - 1)) / first)) * 100) / 100;
}

export type PriorityItem = { slug: string; name: string; state: "claimed" | "expired" | "missing"; priority: number; reason: string;
  factors: { roleWeight: number; upcomingShare: number; marketBoost: number; pastHireShare: number } };

/**
 * Not-yet-verified role skills ranked by
 * roleWeight × (1 + share of upcoming JDs requiring it) × (1 + market rising boost) × (1 + share of past hires in the role requiring it).
 */
export function prioritySkills(input: {
  role: Requirement; studentSkills: StudentSkill[]; upcoming: Requirement[];
  trends: Map<string, { month: string; demand_pct: number }[]>; pastHires: { requirement: Requirement; hires: number }[];
}): PriorityItem[] {
  const mine = new Map(input.studentSkills.map((s) => [s.slug, s]));
  const totalHires = input.pastHires.reduce((a, h) => a + h.hires, 0);
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  return input.role.skills
    .filter((r) => mine.get(r.slug)?.state !== "verified")
    .map((r) => {
      const upcomingShare = input.upcoming.length ? input.upcoming.filter((j) => j.skills.some((s) => s.slug === r.slug)).length / input.upcoming.length : 0;
      const marketBoost = risingBoost(input.trends.get(r.slug) ?? []);
      const pastHireShare = totalHires ? input.pastHires.filter((h) => h.requirement.skills.some((s) => s.slug === r.slug)).reduce((a, h) => a + h.hires, 0) / totalHires : 0;
      const priority = Math.round(r.weight * (1 + upcomingShare) * (1 + marketBoost) * (1 + pastHireShare) * 100) / 100;
      const reasons = [`weight ${r.weight} for ${input.role.label}${r.required ? " (must-have)" : ""}`];
      if (upcomingShare) reasons.push(`required by ${pct(upcomingShare)} of upcoming drives`);
      if (marketBoost) reasons.push(`market demand rising (+${pct(marketBoost)} over 6 months)`);
      if (pastHireShare) reasons.push(`${pct(pastHireShare)} of past ${input.role.label} hires here needed it`);
      const state = (mine.get(r.slug)?.state ?? "missing") as PriorityItem["state"];
      return { slug: r.slug, name: r.name, state, priority, reason: `${r.name}: ${reasons.join("; ")}.`,
        factors: { roleWeight: r.weight, upcomingShare: Math.round(upcomingShare * 100) / 100, marketBoost, pastHireShare: Math.round(pastHireShare * 100) / 100 } };
    })
    .sort((a, b) => b.priority - a.priority);
}
