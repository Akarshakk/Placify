// Asks Gemini to solve each quant question independently and lists disagreements for HUMAN review.
// Never changes answers. Run: npm run validate:aptitude → data/aptitude-disagreements.json
// API failures are NOT disagreements: they are reported separately and make the run exit 1.
import { writeFileSync } from "node:fs";
import { config } from "dotenv";
import { z } from "zod";

config({ path: ".env.local" });

// Free tier allows 15 requests/min; pace uncached calls just under that. Cached answers don't wait.
const MIN_INTERVAL_MS = 4500;
// `working` comes first so the model reasons before committing to an index.
const Answer = z.object({ working: z.string(), answerIndex: z.number().int().min(0).max(3) });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  // Imported after dotenv so env.ts validates the loaded values.
  const { generateJSONWithMeta } = await import("@/lib/llm");
  const { getStaticData } = await import("@/lib/static-data");
  const quant = getStaticData().aptitude.filter((q) => q.topic === "quant");

  const disagreements: Record<string, unknown>[] = [];
  const failed: { id: string; error: string }[] = [];

  for (const q of quant) {
    const t0 = Date.now();
    let cached = false;
    try {
      const res = await generateJSONWithMeta({
        system: "You are a careful maths examiner. Solve the problem step by step, then give the 0-based index (0, 1, 2 or 3) of the single correct option.",
        prompt: `${q.question}\n\nOptions:\n${q.options.map((o, i) => `${i}: ${o}`).join("\n")}`,
        schema: Answer,
        temperature: 0,
      });
      cached = res.cached;
      if (res.data.answerIndex !== q.answerIndex) {
        disagreements.push({
          id: q.id, question: q.question, options: q.options,
          answerIndex: q.answerIndex, storedAnswer: q.options[q.answerIndex],
          modelAnswerIndex: res.data.answerIndex, modelAnswer: q.options[res.data.answerIndex],
          modelWorking: res.data.working,
        });
        console.log(`✗ ${q.id}: bank=${q.answerIndex} "${q.options[q.answerIndex]}" model=${res.data.answerIndex} "${q.options[res.data.answerIndex]}"`);
      } else console.log(`✓ ${q.id}`);
    } catch (e) {
      failed.push({ id: q.id, error: e instanceof Error ? e.message.slice(0, 200) : String(e) });
      console.log(`? ${q.id}: API error (not a disagreement)`);
    }
    if (!cached) await sleep(Math.max(0, MIN_INTERVAL_MS - (Date.now() - t0)));
  }

  writeFileSync("data/aptitude-disagreements.json", JSON.stringify(disagreements, null, 2) + "\n");
  const checked = quant.length - failed.length;
  console.log(`\n${checked}/${quant.length} quant questions checked, ${disagreements.length} disagreement(s) → data/aptitude-disagreements.json`);
  if (failed.length) {
    console.error(`✗ ${failed.length} question(s) could not be checked (API errors) — re-run to finish:\n- ${failed.map((f) => `${f.id}: ${f.error}`).join("\n- ")}`);
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
