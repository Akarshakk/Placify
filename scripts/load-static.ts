// Upserts skills (by slug) and the global question bank (college_id = null, approved = true).
// Student-safe fields → questions.content; answers/tests/rubrics → question_secrets.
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
  const { splitQuestion } = await import("@/lib/engines/questions");
  const db = createAdminClient();
  const { skills, aptitude, coding, interview } = getStaticData();

  // Renamed slugs: rename the row in place so skill ids (and every student_skills row) survive.
  for (const [from, to] of Object.entries({ langchain: "llm-orchestration" })) {
    const { data: old } = await db.from("skills").select("id").eq("slug", from).maybeSingle();
    const { data: cur } = await db.from("skills").select("id").eq("slug", to).maybeSingle();
    if (old && !cur) {
      const { error } = await db.from("skills").update({ slug: to }).eq("id", old.id);
      if (error) throw new Error(`rename ${from}: ${error.message}`);
    }
  }
  const { error: skillErr } = await db
    .from("skills")
    .upsert(skills.map(({ slug, name, category, aliases }) => ({ slug, name, category, aliases })), { onConflict: "slug" });
  if (skillErr) throw new Error(`skills: ${skillErr.message}`);

  const all = [
    ...aptitude.map((q) => ({ type: "aptitude" as const, q, role: null, topic: q.topic, difficulty: q.difficulty })),
    ...coding.map((q) => ({ type: "coding" as const, q, role: null, topic: q.tags[0], difficulty: q.difficulty })),
    ...interview.map((q) => ({ type: "interview" as const, q, role: q.role, topic: q.topic, difficulty: null })),
  ];
  const questions = [];
  const secrets = [];
  for (const { type, q, role, topic, difficulty } of all) {
    const id = uuidFrom(q.id);
    const { content, secret } = splitQuestion(type, q);
    questions.push({ id, college_id: null, approved: true, type, role, topic, difficulty, content });
    secrets.push({ question_id: id, college_id: null, answer: secret });
  }
  const upsert = async (table: string, rows: object[], key: string) => {
    for (let i = 0; i < rows.length; i += 200) {
      const { error } = await db.from(table).upsert(rows.slice(i, i + 200), { onConflict: key });
      if (error) throw new Error(`${table}: ${error.message}`);
    }
  };
  // Fail before touching questions if the secrets table is missing (migration 0005 not applied),
  // otherwise questions would be rewritten without their answers being stored anywhere.
  const { error: probeErr } = await db.from("question_secrets").select("question_id").limit(1);
  if (probeErr) throw new Error(`question_secrets unavailable (run npm run db:push first): ${probeErr.message}`);
  // Questions first: question_secrets.question_id references them.
  await upsert("questions", questions, "id");
  await upsert("question_secrets", secrets, "question_id");

  console.log(`✓ upserted ${skills.length} skills, ${secrets.length} question_secrets, ${aptitude.length} aptitude, ${coding.length} coding, ${interview.length} interview questions`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
