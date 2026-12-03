// GitHub: public repos with the SERVER token (never a user OAuth token). Languages, notable files,
// dependency names and the user's own commit history per repo (coherence = anti-cheating signal).
import { env } from "@/lib/env";
import { fileMatches } from "@/lib/engines/taxonomy";
import { getStaticData } from "@/lib/static-data";
import { ConnectorError, fetchJSON, fetchText, withFixture } from "./http";

const TTL = 6;
const API = "https://api.github.com";
const DETAIL_REPOS = 12;
const RATE_FLOOR = 50;

export type RepoCoherence = { commitCount: number; distinctDays: number; spanDays: number; singleDumpRisk: boolean; coherenceScore: number };
export type GithubRepo = {
  name: string; url: string; description: string | null; pushedAt: string; createdAt: string; sizeKb: number; stars: number;
  languages: Record<string, number>; files: string[]; deps: string[];
  commits: { count: number; first: string | null; last: string | null; distinctDays: number; spanDays: number };
  coherence: RepoCoherence;
};
export type GithubResult = { handle: string; profileUrl: string; repos: GithubRepo[]; skippedForks: number; warnings: string[] };

type ApiRepo = { name: string; full_name: string; html_url: string; description: string | null; fork: boolean; pushed_at: string; created_at: string;
  size: number; stargazers_count: number; default_branch: string };

// Paths worth keeping from the tree: every skills.json detect.files pattern plus the spec's list.
const EXTRA_PATTERNS = ["requirements.txt", "pyproject.toml", "package.json", "pom.xml", "go.mod", ".sql", ".ipynb", "kubernetes/", "helm/"];
let patterns: string[] | undefined;
const interesting = (p: string) => {
  patterns ??= [...new Set([...getStaticData().skills.flatMap((s) => s.detect.files ?? []), ...EXTRA_PATTERNS])];
  return patterns.some((x) => fileMatches(p, x)) || /(^|\/)docker-compose[^/]*$/.test(p);
};

/** Dependency names from a manifest's text. */
export function parseDeps(file: string, text: string): string[] {
  const base = file.split("/").pop()!;
  try {
    if (base === "package.json") {
      const j = JSON.parse(text);
      return [...Object.keys(j.dependencies ?? {}), ...Object.keys(j.devDependencies ?? {})];
    }
  } catch {
    return [];
  }
  if (base === "requirements.txt") {
    return text.split("\n").map((l) => l.replace(/#.*/, "").trim()).filter((l) => l && !l.startsWith("-"))
      .map((l) => l.split(/[<>=~!;\[\s]/)[0].toLowerCase()).filter((n) => /^[a-z0-9_.-]+$/.test(n));
  }
  if (base === "pyproject.toml") {
    const pep621 = [...(/\bdependencies\s*=\s*\[([\s\S]*?)\]/.exec(text)?.[1] ?? "").matchAll(/["']([A-Za-z0-9_.-]+)/g)].map((m) => m[1]);
    const poetry = [...(/\[tool\.poetry\.(?:dev-)?dependencies\]([\s\S]*?)(?:\n\[|$)/.exec(text)?.[1] ?? "").matchAll(/^\s*([A-Za-z0-9_.-]+)\s*=/gm)]
      .map((m) => m[1]).filter((n) => n !== "python");
    return [...pep621, ...poetry].map((n) => n.toLowerCase());
  }
  if (base === "pom.xml") return [...text.matchAll(/<artifactId>\s*([^<\s]+)\s*<\/artifactId>/g)].map((m) => m[1]);
  if (base === "build.gradle" || base === "build.gradle.kts") {
    return [...text.matchAll(/["']([\w.-]+):([\w.-]+)(?::[^"']*)?["']/g)].map((m) => m[2]);
  }
  return [];
}
const DEP_FILES = ["package.json", "requirements.txt", "pyproject.toml", "pom.xml", "build.gradle", "build.gradle.kts"];

const DAY = 86_400_000;
export function coherenceOf(dates: string[], languageBytes: number): RepoCoherence {
  const days = new Set(dates.map((d) => d.slice(0, 10)));
  const times = dates.map((d) => Date.parse(d)).sort((a, b) => a - b);
  const spanDays = times.length ? Math.round((times[times.length - 1] - times[0]) / DAY) : 0;
  const commitCount = dates.length;
  // More commits spread over more days = higher.
  const coherenceScore = Math.round((0.5 * Math.min(1, commitCount / 20) + 0.5 * Math.min(1, days.size / 10)) * 100) / 100;
  return { commitCount, distinctDays: days.size, spanDays, singleDumpRisk: commitCount <= 2 && languageBytes >= 20_000, coherenceScore };
}

export async function fetchGithub(handle: string): Promise<GithubResult & { source: "live" | "fixture" }> {
  return withFixture("github", handle, () => fetchGithubLive(handle));
}

async function fetchGithubLive(handle: string): Promise<GithubResult> {
  const headers = { Authorization: `Bearer ${env.GITHUB_TOKEN}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" };
  const warnings: string[] = [];
  let low = false;
  const gh = async <T>(p: string) => {
    if (low) return null;
    const r = await fetchJSON<T>(`${API}${p}`, { headers, ttlHours: TTL });
    const remaining = Number(r.headers?.get("x-ratelimit-remaining"));
    if (Number.isFinite(remaining) && remaining < RATE_FLOOR) {
      low = true;
      warnings.push(`GitHub rate limit low (${remaining} left): returning partial results`);
    }
    return r;
  };

  const list = await gh<ApiRepo[]>(`/users/${encodeURIComponent(handle)}/repos?per_page=30&sort=pushed&type=owner`);
  if (!list || list.status === 404) throw new ConnectorError(404, `GitHub user ${handle} not found`);
  if (list.status !== 200 || !Array.isArray(list.body)) throw new ConnectorError(list.status, `GitHub repos: HTTP ${list.status}`);
  const own = list.body.filter((r) => !r.fork).sort((a, b) => b.pushed_at.localeCompare(a.pushed_at));

  const repos: GithubRepo[] = [];
  for (const r of own.slice(0, DETAIL_REPOS)) {
    const base = `/repos/${r.full_name}`;
    const langs = (await gh<Record<string, number>>(`${base}/languages`))?.body ?? {};
    const tree = await gh<{ tree?: { path: string; type: string }[] }>(`${base}/git/trees/${encodeURIComponent(r.default_branch)}?recursive=1`);
    const paths = (tree?.status === 200 ? tree.body.tree ?? [] : []).filter((t) => t.type === "blob" || t.type === "tree").map((t) => t.path);
    const files = paths.filter(interesting).slice(0, 200);

    const deps = new Set<string>();
    for (const name of DEP_FILES) {
      const file = paths.filter((p) => p.split("/").pop() === name).sort((a, b) => a.split("/").length - b.split("/").length)[0];
      if (!file || low) continue;
      const raw = await fetchText(`https://raw.githubusercontent.com/${r.full_name}/${encodeURIComponent(r.default_branch)}/${file}`, { ttlHours: TTL });
      if (raw.status === 200 && typeof raw.body === "string") parseDeps(file, raw.body).forEach((d) => deps.add(d));
    }

    const commits = await gh<{ commit: { author: { date: string } | null } }[]>(`${base}/commits?author=${encodeURIComponent(handle)}&per_page=100`);
    const dates = (commits?.status === 200 && Array.isArray(commits.body) ? commits.body : [])
      .map((c) => c.commit.author?.date).filter((d): d is string => !!d).sort();
    const coherence = coherenceOf(dates, Object.values(langs).reduce((a, b) => a + b, 0));

    repos.push({
      name: r.name, url: r.html_url, description: r.description, pushedAt: r.pushed_at, createdAt: r.created_at, sizeKb: r.size, stars: r.stargazers_count,
      languages: langs, files, deps: [...deps],
      commits: { count: dates.length, first: dates[0] ?? null, last: dates[dates.length - 1] ?? null, distinctDays: coherence.distinctDays, spanDays: coherence.spanDays },
      coherence,
    });
    if (low) break;
  }
  return { handle, profileUrl: `https://github.com/${handle}`, repos, skippedForks: list.body.length - own.length, warnings };
}
