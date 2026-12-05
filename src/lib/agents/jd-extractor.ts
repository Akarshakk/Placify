// JD extraction agent: ONE generateJSON call turns JD text into skill requirements + criteria, normalized
// against the taxonomy. Also drafts (never applies) an eligibility rule in the Phase 8 grammar.
import { z } from "zod";
import { generateJSON } from "@/lib/llm";
import { normalizeSkill } from "@/lib/engines/taxonomy";
import { guessRoleSlug } from "@/lib/engines/matching";
import type { FieldClause as Clause } from "@/lib/engines/eligibility";
import { BRANCHES, type Branch } from "@/types/roles";

const RawJd = z.object({
  role: z.string(),
  required_skills: z.array(z.object({ name: z.string(), importance: z.enum(["must", "nice"]) })),
  min_cgpa: z.number().min(0).max(10).nullable().optional(),
  branches: z.array(z.string()).nullable().optional(),
  max_backlogs: z.number().int().min(0).nullable().optional(),
  ctc_lpa: z.number().min(0).nullable().optional(),
  location: z.string().nullable().optional(),
  rounds: z.array(z.string()).nullable().optional(),
});
export type RawJd = z.infer<typeof RawJd>;

export type Extracted = {
  role: string; roleSlug: string | null; skills: { slug: string; weight: number; required: boolean }[]; unmapped: { name: string; importance: string }[];
  min_cgpa: number | null; branches: Branch[] | null; max_backlogs: number | null; ctc_lpa: number | null; location: string | null; rounds: string[];
  source: "llm";
};

const BRANCH_ALIASES: [RegExp, Branch][] = [
  [/computer|cse|\bcs\b|cs ?e/i, "CSE"], [/information tech|\bit\b/i, "IT"], [/data science|\bds\b/i, "DS"], [/\bai\b|aiml|artificial|machine learning/i, "AIML"],
  [/electronics|extc|\bece\b|telecom/i, "EXTC"], [/electrical|\beee\b/i, "EEE"], [/mechanical|mech/i, "MECH"], [/civil/i, "CIVIL"], [/chemical|chem/i, "CHEM"],
];

/** Pure: model output → stored `jds.extracted` (must 1.0, nice 0.5; unknown skill names kept in `unmapped`). */
export function normalizeJd(raw: RawJd, fallbackRole: string): Extracted {
  const bySlug = new Map<string, { slug: string; weight: number; required: boolean }>();
  const unmapped: { name: string; importance: string }[] = [];
  for (const s of raw.required_skills) {
    const slug = normalizeSkill(s.name);
    if (!slug) {
      unmapped.push(s);
      continue;
    }
    const required = s.importance === "must";
    const prev = bySlug.get(slug);
    if (!prev || (required && !prev.required)) bySlug.set(slug, { slug, weight: required ? 1 : 0.5, required });
  }
  const branches = raw.branches?.length
    ? [...new Set(raw.branches.flatMap((b) => (BRANCHES as readonly string[]).includes(b.toUpperCase()) ? [b.toUpperCase() as Branch]
      : BRANCH_ALIASES.filter(([re]) => re.test(b)).map(([, code]) => code)))]
    : null;
  const role = raw.role.trim() || fallbackRole;
  return { role, roleSlug: guessRoleSlug(role), skills: [...bySlug.values()], unmapped, min_cgpa: raw.min_cgpa ?? null,
    branches: branches?.length ? branches : null, max_backlogs: raw.max_backlogs ?? null, ctc_lpa: raw.ctc_lpa ?? null, location: raw.location ?? null,
    rounds: raw.rounds ?? [], source: "llm" };
}

/** Eligibility rule draft from the JD's criteria (Phase 8 grammar). Officers apply it explicitly. */
export function suggestRule(e: Extracted): { all: Clause[] } {
  const all: Clause[] = [];
  if (e.min_cgpa !== null) all.push({ field: "cgpa", op: ">=", value: e.min_cgpa });
  if (e.max_backlogs !== null) all.push(e.max_backlogs === 0 ? { field: "active_backlogs", op: "==", value: 0 } : { field: "active_backlogs", op: "<=", value: e.max_backlogs });
  if (e.branches) all.push({ field: "branch", op: "in", value: e.branches });
  return { all };
}

/** who: the rate-limit subject (user id, or "invite:<id>" for the public link); 30 real extractions per hour. */
export async function extractJd(text: string, roleHint: string, who?: string): Promise<Extracted> {
  const raw = await generateJSON({
    ...(who ? { rateLimit: { bucket: "llm:jd-extract" as const, who } } : {}),
    system: "You read campus-placement job descriptions and extract structured requirements. Use only what the text states; never invent criteria. "
      + "Skill names should be specific technologies or skills (e.g. 'Java', 'SQL', 'Docker', 'Data Structures'), one per entry. "
      + "importance is 'must' for required/mandatory skills and 'nice' for preferred/good-to-have. Use null when a criterion is not stated.",
    prompt: `Role hint: ${roleHint || "(none)"}\n\nJob description:\n"""\n${text.slice(0, 12_000)}\n"""`,
    schema: RawJd,
  });
  return normalizeJd(raw, roleHint);
}
