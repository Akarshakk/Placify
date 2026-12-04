// Record live connector output for the HERO_* handles into data/fixtures/<connector>/<handle>.json,
// the fallback used when a live API is down or rate-limited during the demo.
// Run: npm run record:fixtures
import { mkdir, writeFile } from "node:fs/promises";
import { config } from "dotenv";

config({ path: ".env.local", quiet: true });

async function main() {
  const { env } = await import("@/lib/env");
  const { fetchGithub } = await import("@/lib/connectors/github");
  const { fetchLeetcode } = await import("@/lib/connectors/leetcode");
  const { fetchCodeforces } = await import("@/lib/connectors/codeforces");
  const jobs: [string, string | undefined, (h: string) => Promise<{ source: string }>][] = [
    ["github", env.HERO_GITHUB_USERNAME, fetchGithub],
    ["leetcode", env.HERO_LEETCODE_USERNAME, fetchLeetcode],
    ["codeforces", env.HERO_CODEFORCES_HANDLE, fetchCodeforces],
  ];
  let failed = 0;
  for (const [name, handle, fn] of jobs) {
    if (!handle) {
      console.log(`SKIP ${name}: HERO handle not set`);
      continue;
    }
    try {
      const { source, ...data } = await fn(handle) as { source: string; profileFields?: Record<string, string> };
      // Privacy: never commit real names / college / city. Ownership checks always fetch live, never from fixtures.
      if (data.profileFields) data.profileFields = Object.fromEntries(Object.keys(data.profileFields).map((k) => [k, ""]));
      if (source !== "live") throw new Error("live fetch failed (got fixture)");
      await mkdir(`data/fixtures/${name}`, { recursive: true });
      const file = `data/fixtures/${name}/${handle.toLowerCase()}.json`;
      await writeFile(file, JSON.stringify(data, null, 2) + "\n");
      console.log(`OK   ${name}: ${file}`);
    } catch (e) {
      failed++;
      console.log(`FAIL ${name} (${handle}): ${e instanceof Error ? e.message : e}`);
    }
  }
  process.exit(failed ? 1 : 0);
}

main();
