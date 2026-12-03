// Read models for skill pages: a student's skills grouped by category, with explanations.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Explanation, SkillState } from "@/lib/engines/verification";
import { SKILL_CATEGORIES } from "@/lib/static-data";

export type SkillView = {
  slug: string; name: string; category: string; state: SkillState; confidence: number | null; origin: string | null;
  verified_at: string | null; expires_at: string | null; expiring_soon: boolean; explanation: Explanation | null;
};

/** Reads through the caller's RLS client, so callers only ever see rows they may see. */
export async function loadSkills(db: SupabaseClient, studentId: string): Promise<SkillView[]> {
  const { data, error } = await db.from("student_skills")
    .select("state, confidence, origin, verified_at, expires_at, expiring_soon, explanation, skills(slug, name, category)")
    .eq("student_id", studentId);
  if (error) throw new Error(`student_skills: ${error.message}`);
  return data.map(({ skills, confidence, ...r }) => {
    const k = skills as unknown as { slug: string; name: string; category: string };
    return { ...(r as Omit<SkillView, "slug" | "name" | "category" | "confidence">), slug: k.slug, name: k.name, category: k.category, confidence: confidence === null ? null : Number(confidence) };
  });
}

const RANK: Record<string, number> = { verified: 0, expired: 1, claimed: 2 };

export function groupByCategory(skills: SkillView[]) {
  const sorted = [...skills].sort((a, b) => RANK[a.state] - RANK[b.state] || (b.confidence ?? 0) - (a.confidence ?? 0) || a.name.localeCompare(b.name));
  const groups = SKILL_CATEGORIES.map((category) => ({ category, skills: sorted.filter((s) => s.category === category) })).filter((g) => g.skills.length);
  const count = (s: string) => skills.filter((k) => k.state === s).length;
  return { counts: { verified: count("verified"), expired: count("expired"), claimed: count("claimed"), expiringSoon: skills.filter((s) => s.expiring_soon).length }, groups };
}
