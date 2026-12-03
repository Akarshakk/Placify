// Smoke test for src/lib/llm.ts. Run: npm run smoke:llm (twice to exercise the cache).
import { config } from "dotenv";
import { z } from "zod";

config({ path: ".env.local" });

async function main() {
  // Imported after dotenv so env.ts validates the loaded values.
  const { generateJSONWithMeta } = await import("@/lib/llm");

  const { data, cached, latencyMs } = await generateJSONWithMeta({
    system: "You extract technical skills from text. Return lowercase skill names.",
    prompt:
      "Extract technical skills from: 'Built a REST API in FastAPI with PostgreSQL, containerised with Docker'",
    schema: z.object({ skills: z.array(z.string()), category: z.string() }),
  });

  console.log("result:", JSON.stringify(data));
  console.log("latency:", `${latencyMs}ms`);
  console.log("cache hit:", cached);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
