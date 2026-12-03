// Upserts skills (by slug) and the global question bank (college_id = null, approved = true).
// Idempotent: question ids are deterministic UUIDs derived from the JSON ids. Run: npm run load:static
import { createHash } from "node:crypto";
import { config } from "dotenv";

config({ path: ".env.local" });

/** Stable UUID (v5-shaped) from a string id, so re-runs update instead of duplicating. */
function uuidFrom(id: string) {
  const h = createHash("sha1").update(`quasar:question:${id}`).digest("hex");
  const variant = ((parseInt(h[16], 16) & 0x3) | 0x8).toString(16);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${variant}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

async function main() {
  const { createAdminClient } = await import("@/lib/supabase/admin");
  const { getStaticData } = await import("@/lib/static-data");
  const db = createAdminClient();
  const { skills, aptitude, coding, interview } = getStaticData();

  const { error: skillErr } = await db
    .from("skills")
    .upsert(skills.map(({ slug, name, category, aliases }) => ({ slug, name, category, aliases })), { onConflict: "slug" });
  if (skillErr) throw new Error(`skills: ${skillErr.message}`);

  const base = { college_id: null, approved: true };
  const questions = [
    ...aptitude.map((q) => ({ ...base, id: uuidFrom(q.id), type: "aptitude", role: null, topic: q.topic, difficulty: q.difficulty, content: q })),
    ...coding.map((q) => ({ ...base, id: uuidFrom(q.id), type: "coding", role: null, topic: q.tags[0], difficulty: q.difficulty, content: q })),
    ...interview.map((q) => ({ ...base, id: uuidFrom(q.id), type: "interview", role: q.role, topic: q.topic, difficulty: null, content: q })),
  ];
  for (let i = 0; i < questions.length; i += 200) {
    const { error } = await db.from("questions").upsert(questions.slice(i, i + 200), { onConflict: "id" });
    if (error) throw new Error(`questions: ${error.message}`);
  }

  console.log(`✓ upserted ${skills.length} skills, ${aptitude.length} aptitude, ${coding.length} coding, ${interview.length} interview questions`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
