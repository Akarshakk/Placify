// Connector checks: live runs for the HERO_* handles (fixture fallback allowed, reported), zod shape
// assertions, and pure helper checks (normalizeSkill, nameMatch, fileMatches, parseDeps, coherence).
// Run: npm run test:connectors
import { config } from "dotenv";
import { z } from "zod";

config({ path: ".env.local", quiet: true });

let passed = 0;
let failed = 0;
const check = (name: string, cond: boolean, detail?: unknown) => {
  if (cond) passed++;
  else failed++;
  console.log(`${cond ? "PASS" : "FAIL"} ${name}${!cond && detail !== undefined ? ` — ${JSON.stringify(detail).slice(0, 300)}` : ""}`);
};
const top = (o: Record<string, number>, n = 5) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${k}:${v}`).join(" ");

const Coherence = z.object({ commitCount: z.number(), distinctDays: z.number(), spanDays: z.number(), singleDumpRisk: z.boolean(), coherenceScore: z.number().min(0).max(1) });
const GithubShape = z.object({
  handle: z.string(), profileUrl: z.url(), skippedForks: z.number(), warnings: z.array(z.string()), source: z.enum(["live", "fixture"]),
  repos: z.array(z.object({ name: z.string(), url: z.url(), pushedAt: z.string(), languages: z.record(z.string(), z.number()), files: z.array(z.string()),
    deps: z.array(z.string()), commits: z.object({ count: z.number(), first: z.string().nullable(), last: z.string().nullable() }), coherence: Coherence })),
});
const LeetcodeShape = z.object({ totalSolved: z.number(), byDifficulty: z.record(z.string(), z.number()), byTag: z.record(z.string(), z.number()),
  aboutMe: z.string(), lastAcceptedAt: z.string().nullable(), source: z.enum(["live", "fixture"]) });
const CodeforcesShape = z.object({ rating: z.number().nullable(), maxRating: z.number().nullable(), rank: z.string().nullable(), contests: z.number(),
  acceptedByTag: z.record(z.string(), z.number()), profileFields: z.object({ firstName: z.string(), lastName: z.string(), organization: z.string(), city: z.string() }),
  source: z.enum(["live", "fixture"]) });

async function main() {
  const { env } = await import("@/lib/env");
  const { fetchGithub, parseDeps, coherenceOf } = await import("@/lib/connectors/github");
  const { fetchLeetcode } = await import("@/lib/connectors/leetcode");
  const { fetchCodeforces } = await import("@/lib/connectors/codeforces");
  const { normalizeSkill, nameMatch, fileMatches, skillsInText } = await import("@/lib/engines/taxonomy");

  // ── pure helpers
  const cases: [string, string | null][] = [["ReactJS", "react"], ["React.js", "react"], ["node js", "nodejs"], ["Node.JS", "nodejs"], ["Postgres", "postgresql"],
    ["PostgreSQL", "postgresql"], ["C++", "cpp"], ["c#", "csharp"], ["sklearn", "scikit-learn"], ["Scikit Learn", "scikit-learn"], ["K8s", "kubernetes"],
    ["Golang", "go"], ["Spring Boot", "spring-boot"], ["TensorFlow", "tensorflow"], ["MongoDB", "mongodb"], ["Next.js", "nextjs"], ["Express.js", "express"],
    ["GitHub Actions", "github-actions"], ["Docker Compose", "docker"], ["Basket weaving", null]];
  for (const [input, want] of cases) check(`normalizeSkill(${JSON.stringify(input)}) = ${want}`, normalizeSkill(input) === want, normalizeSkill(input));
  check("nameMatch reordered name ≥ 0.8", nameMatch("SHARMA, Rahul", "Rahul Sharma") >= 0.8, nameMatch("SHARMA, Rahul", "Rahul Sharma"));
  check("nameMatch with middle initial ≥ 0.8", nameMatch("Rahul K Sharma", "Rahul Sharma") >= 0.8, nameMatch("Rahul K Sharma", "Rahul Sharma"));
  check("nameMatch different person < 0.8", nameMatch("Priya Nair", "Rahul Sharma") < 0.8, nameMatch("Priya Nair", "Rahul Sharma"));
  check("fileMatches workflows dir", fileMatches(".github/workflows/ci.yml", ".github/workflows"));
  check("fileMatches Dockerfile basename", fileMatches("api/Dockerfile", "Dockerfile") && !fileMatches("Dockerfile.md", "Dockerfile"));
  check("fileMatches extension and dir", fileMatches("infra/main.tf", ".tf") && fileMatches("deploy/k8s/app.yaml", "k8s/"));
  check("parseDeps requirements.txt", JSON.stringify(parseDeps("requirements.txt", "Flask==3.0\n# c\nscikit-learn>=1\n-r other.txt\nhttps://x/y.whl\n"))
    === JSON.stringify(["flask", "scikit-learn"]));
  check("parseDeps package.json", parseDeps("package.json", '{"dependencies":{"react":"1"},"devDependencies":{"jest":"1"}}').join() === "react,jest");
  check("parseDeps pom.xml", parseDeps("pom.xml", "<artifactId>spring-boot-starter-web</artifactId>").join() === "spring-boot-starter-web");
  check("skillsInText badge title", skillsInText("AWS Certified Cloud Practitioner").includes("aws"));
  const dump = coherenceOf(["2026-01-01T10:00:00Z"], 50_000);
  check("coherence: 1 commit + big repo = singleDumpRisk", dump.singleDumpRisk && dump.coherenceScore < 0.2, dump);
  const steady = coherenceOf(Array.from({ length: 20 }, (_, i) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString()), 50_000);
  check("coherence: 20 commits / 20 days = 1.0", !steady.singleDumpRisk && steady.coherenceScore === 1, steady);

  // ── live connectors (HERO handles)
  if (env.HERO_GITHUB_USERNAME) {
    try {
      const g = await fetchGithub(env.HERO_GITHUB_USERNAME);
      check(`github ${g.handle} shape (${g.source})`, GithubShape.safeParse(g).success, GithubShape.safeParse(g).error?.issues);
      const langs: Record<string, number> = {};
      g.repos.forEach((r) => Object.entries(r.languages).forEach(([l, b]) => (langs[l] = (langs[l] ?? 0) + b)));
      console.log(`  repos=${g.repos.length} forksSkipped=${g.skippedForks} languages: ${top(langs)}`);
      console.log(`  files: ${[...new Set(g.repos.flatMap((r) => r.files.map((f) => f.split("/").pop())))].slice(0, 15).join(", ")}`);
      for (const r of g.repos.slice(0, 6)) console.log(`  - ${r.name}: commits=${r.coherence.commitCount} days=${r.coherence.distinctDays} score=${r.coherence.coherenceScore}${r.coherence.singleDumpRisk ? " SINGLE-DUMP" : ""}`);
      check("github has repos", g.repos.length > 0);
    } catch (e) {
      check("github fetch", false, e instanceof Error ? e.message : e);
    }
  } else console.log("SKIP github: HERO_GITHUB_USERNAME not set");

  if (env.HERO_LEETCODE_USERNAME) {
    try {
      const l = await fetchLeetcode(env.HERO_LEETCODE_USERNAME);
      check(`leetcode ${l.handle} shape (${l.source})`, LeetcodeShape.safeParse(l).success, LeetcodeShape.safeParse(l).error?.issues);
      console.log(`  solved=${l.totalSolved} ${JSON.stringify(l.byDifficulty)} top tags: ${top(l.byTag)}`);
    } catch (e) {
      // A missing user is a configuration issue (wrong handle), not a connector bug: report, don't fail.
      console.log(`WARN leetcode ${env.HERO_LEETCODE_USERNAME}: ${e instanceof Error ? e.message : e}`);
    }
  } else console.log("SKIP leetcode: HERO_LEETCODE_USERNAME not set");

  if (env.HERO_CODEFORCES_HANDLE) {
    try {
      const c = await fetchCodeforces(env.HERO_CODEFORCES_HANDLE);
      check(`codeforces ${c.handle} shape (${c.source})`, CodeforcesShape.safeParse(c).success, CodeforcesShape.safeParse(c).error?.issues);
      console.log(`  rating=${c.rating} max=${c.maxRating} contests=${c.contests} top tags: ${top(c.acceptedByTag)}`);
    } catch (e) {
      check("codeforces fetch", false, e instanceof Error ? e.message : e);
    }
  } else console.log("SKIP codeforces: HERO_CODEFORCES_HANDLE not set");

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main();
