// Recompute verified skills. Run: npm run recompute -- --student <email|id>   |   npm run recompute -- --all-with-evidence
import { config } from "dotenv";

config({ path: ".env.local", quiet: true });

async function main() {
  const { createAdminClient } = await import("@/lib/supabase/admin");
  const { recomputeStudentSkills } = await import("@/lib/skills");
  const db = createAdminClient();
  const args = process.argv.slice(2);
  const i = args.indexOf("--student");
  let ids: string[];
  if (i >= 0 && args[i + 1]) {
    const who = args[i + 1];
    const { data } = who.includes("@") ? await db.from("profiles").select("id").eq("email", who).maybeSingle() : { data: { id: who } };
    if (!data) throw new Error(`no profile for ${who}`);
    ids = [data.id as string];
  } else if (args.includes("--all-with-evidence")) {
    const seen = new Set<string>();
    for (let from = 0; ; from += 1000) {
      const { data, error } = await db.from("evidence").select("student_id").range(from, from + 999);
      if (error) throw new Error(error.message);
      data.forEach((r) => seen.add(r.student_id as string));
      if (data.length < 1000) break;
    }
    ids = [...seen];
  } else {
    console.log("usage: npm run recompute -- --student <email|id> | --all-with-evidence");
    process.exit(2);
  }
  const total = { changed: 0, verified: 0, expired: 0, claimed: 0 };
  for (const id of ids) {
    const r = await recomputeStudentSkills(id);
    for (const k of Object.keys(total) as (keyof typeof total)[]) total[k] += r[k];
    if (ids.length === 1) console.log(id, r);
  }
  console.log(`recomputed ${ids.length} student(s):`, total);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
