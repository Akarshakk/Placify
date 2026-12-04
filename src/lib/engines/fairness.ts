// Fairness check (Phase 14): four-fifths impact ratios per drive stage, with small-group suppression and a
// Fisher exact p-value for flagged groups. Pure. Attributes are used in aggregate only, never as model inputs.

export const METHODOLOGY = "Four-fifths rule of thumb (29 CFR 1607.4(D)): a group selected at under 80% of the best group's rate is flagged. "
  + "Inspired by NYC Local Law 144 bias audits and EU AI Act high-risk obligations. Gender and category are collected only with the student's consent, "
  + "used only in aggregate, and never as inputs to any model. Groups with fewer than 10 students or under 2% of the pool are suppressed as insufficient data. "
  + "A flag is a prompt for human review, not proof of discrimination.";

export const MIN_N = 10;
export const MIN_SHARE = 0.02;
export const THRESHOLD = 0.8;

export type Person = { id: string; gender: string | null; category: string | null; branch: string | null; tier: number | null; consent: boolean };
export type Attribute = "gender" | "category" | "branch" | "tier" | "gender_x_category";
export type Group = { group: string; n: number; selected: number; rate: number; impactRatio: number | null; suppressed: boolean; flagged: boolean; pValue: number | null; note?: string };
export type AttributeResult = { attribute: Attribute; groups: Group[]; worstRatio: number | null; flagged: string[] };
export type StageResult = { stage: string; pool: number; selected: number; consentCoverage: number; attributes: AttributeResult[] };

const SENSITIVE = new Set<Attribute>(["gender", "category", "gender_x_category"]);
const r3 = (x: number) => Math.round(x * 1000) / 1000;

const logFact = (() => { const c = [0]; return (n: number) => { for (let i = c.length; i <= n; i++) c[i] = c[i - 1] + Math.log(i); return c[n]; }; })();
/** Two-sided Fisher exact test on [[a, b], [c, d]] (sum of table probabilities ≤ the observed one). */
export function fisherExact(a: number, b: number, c: number, d: number): number {
  const r1 = a + b, r2 = c + d, c1 = a + c, n = r1 + r2;
  const p = (x: number) => Math.exp(logFact(r1) + logFact(r2) + logFact(c1) + logFact(n - c1) - logFact(n) - logFact(x) - logFact(r1 - x) - logFact(c1 - x) - logFact(r2 - c1 + x));
  const observed = p(a);
  let total = 0;
  for (let x = Math.max(0, c1 - r2); x <= Math.min(r1, c1); x++) { const px = p(x); if (px <= observed * (1 + 1e-7)) total += px; }
  return Math.min(1, Math.round(total * 1e4) / 1e4);
}

const keyOf = (p: Person, attr: Attribute): string | null =>
  attr === "gender_x_category" ? (p.gender && p.category ? `${p.gender}×${p.category}` : null)
  : attr === "tier" ? (p.tier === null ? null : `Tier ${p.tier}`)
  : p[attr];

/** Impact ratios for one attribute over a pool. */
export function impactTable(pool: Person[], selected: Set<string>, attr: Attribute): AttributeResult {
  const people = SENSITIVE.has(attr) ? pool.filter((p) => p.consent) : pool;
  const by = new Map<string, Person[]>();
  for (const p of people) { const k = keyOf(p, attr); if (k) by.set(k, [...(by.get(k) ?? []), p]); }
  const total = people.length;
  const raw = [...by].map(([group, ps]) => {
    const sel = ps.filter((p) => selected.has(p.id)).length;
    return { group, n: ps.length, selected: sel, rate: ps.length ? sel / ps.length : 0, suppressed: ps.length < MIN_N || ps.length < MIN_SHARE * total };
  });
  // Intersectional cells are only reported when every cell is large enough.
  if (attr === "gender_x_category" && raw.some((g) => g.n < MIN_N)) {
    return { attribute: attr, groups: [], worstRatio: null, flagged: [] };
  }
  const max = Math.max(0, ...raw.filter((g) => !g.suppressed).map((g) => g.rate));
  const totSel = raw.reduce((a, g) => a + g.selected, 0);
  const groups: Group[] = raw.sort((a, b) => b.n - a.n).map((g) => {
    if (g.suppressed) return { ...g, rate: r3(g.rate), impactRatio: null, flagged: false, pValue: null, note: "insufficient data" };
    const impactRatio = max ? r3(g.rate / max) : null;
    const flagged = impactRatio !== null && impactRatio < THRESHOLD;
    const pValue = flagged ? fisherExact(g.selected, g.n - g.selected, totSel - g.selected, total - g.n - (totSel - g.selected)) : null;
    return { ...g, rate: r3(g.rate), impactRatio, flagged, pValue };
  });
  const ratios = groups.map((g) => g.impactRatio).filter((x): x is number => x !== null);
  return { attribute: attr, groups, worstRatio: ratios.length > 1 ? Math.min(...ratios) : null, flagged: groups.filter((g) => g.flagged).map((g) => g.group) };
}

export function analyzeStage(stage: string, pool: Person[], selected: Set<string>, attrs: Attribute[]): StageResult {
  return { stage, pool: pool.length, selected: pool.filter((p) => selected.has(p.id)).length,
    consentCoverage: pool.length ? r3(pool.filter((p) => p.consent).length / pool.length) : 0,
    attributes: attrs.map((a) => impactTable(pool, selected, a)) };
}

/** Flags as stable keys ("shortlisted:gender:F") for "is this flag new?" comparisons. */
export const flagKeys = (stages: StageResult[]) =>
  stages.flatMap((s) => s.attributes.flatMap((a) => a.flagged.map((g) => `${s.stage}:${a.attribute}:${g}`)));
