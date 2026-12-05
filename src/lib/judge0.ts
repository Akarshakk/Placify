// Code runner. Judge0 (batch submissions, base64, polled with backoff) when JUDGE0_URL/KEY are set.
// Otherwise, outside production only, a local dev runner (child_process, temp dir, 5 s per test,
// python3/node only) flagged runner:'local-dev'. Production without Judge0 → 503.
import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AppError } from "@/lib/api";
import { env, integrations } from "@/lib/env";

export type Language = "python3" | "cpp" | "java" | "javascript";
export type TestCase = { stdin: string; stdout: string };
export type TestResult = { passed: boolean; stdout: string; stderr: string; time: number | null; status: string };
export type RunResult = { runner: "judge0" | "local-dev"; results: TestResult[] };

const TIMEOUT_MS = 5000;
const JUDGE0_LANG: Record<Language, number> = { python3: 71, cpp: 54, java: 62, javascript: 63 };

/** Output equality ignoring trailing whitespace per line and surrounding blank lines. */
export const sameOutput = (a: string, b: string) => {
  const norm = (s: string) => s.replace(/\r\n/g, "\n").split("\n").map((l) => l.trimEnd()).join("\n").trim();
  return norm(a) === norm(b);
};

export async function runCode(p: { language: Language; source: string; tests: TestCase[] }): Promise<RunResult> {
  if (integrations.judge0) return { runner: "judge0", results: await runJudge0(p) };
  if (process.env.NODE_ENV === "production") throw new AppError(503, "code runner not configured");
  return { runner: "local-dev", results: await runLocal(p) };
}

// ── Judge0 ────────────────────────────────────────────────────────────
const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");
const unb64 = (s: string | null) => (s ? Buffer.from(s, "base64").toString("utf8") : "");

async function judge0(path: string, init?: RequestInit) {
  const url = env.JUDGE0_URL!.replace(/\/$/, "") + path;
  // RapidAPI-hosted Judge0 uses RapidAPI headers; self-hosted uses X-Auth-Token.
  const auth: Record<string, string> = url.includes("rapidapi.com")
    ? { "X-RapidAPI-Key": env.JUDGE0_KEY!, "X-RapidAPI-Host": new URL(url).host }
    : { "X-Auth-Token": env.JUDGE0_KEY! };
  const res = await fetch(url, { ...init, headers: { "content-type": "application/json", ...auth, ...init?.headers }, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new AppError(502, `Judge0 ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

type J0 = { token: string; status: { id: number; description: string }; stdout: string | null; stderr: string | null; compile_output: string | null; time: string | null };

async function runJudge0({ language, source, tests }: { language: Language; source: string; tests: TestCase[] }): Promise<TestResult[]> {
  const created = (await judge0("/submissions/batch?base64_encoded=true", { method: "POST", body: JSON.stringify({
    submissions: tests.map((t) => ({ language_id: JUDGE0_LANG[language], source_code: b64(source), stdin: b64(t.stdin), cpu_time_limit: TIMEOUT_MS / 1000 })),
  }) })) as { token: string }[];
  const tokens = created.map((c) => c.token).join(",");
  for (let i = 0, wait = 500; i < 12; i++, wait = Math.min(wait * 1.6, 4000)) {
    await new Promise((r) => setTimeout(r, wait));
    const { submissions } = (await judge0(`/submissions/batch?tokens=${tokens}&base64_encoded=true&fields=token,status,stdout,stderr,compile_output,time`)) as { submissions: J0[] };
    if (submissions.every((s) => s.status.id > 2)) { // 1 queued, 2 processing
      return submissions.map((s, k) => {
        const stdout = unb64(s.stdout);
        return { passed: s.status.id === 3 && sameOutput(stdout, tests[k].stdout), stdout, stderr: unb64(s.stderr) || unb64(s.compile_output),
          time: s.time ? Number(s.time) : null, status: s.status.description };
      });
    }
  }
  throw new AppError(504, "Judge0 did not finish in time");
}

// ── Local dev runner ──────────────────────────────────────────────────
const LOCAL: Partial<Record<Language, { file: string; cmd: string }>> = { python3: { file: "main.py", cmd: "python3" }, javascript: { file: "main.js", cmd: "node" } };

async function runLocal({ language, source, tests }: { language: Language; source: string; tests: TestCase[] }): Promise<TestResult[]> {
  const lang = LOCAL[language];
  if (!lang) throw new AppError(400, `The local dev runner supports python3 and javascript only (got ${language}); configure Judge0 for ${language}`);
  const dir = await mkdtemp(join(tmpdir(), "placify-run-"));
  try {
    const file = join(dir, lang.file);
    await writeFile(file, source);
    const results: TestResult[] = [];
    for (const t of tests) results.push(await runOne(lang.cmd, file, dir, t));
    return results;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function runOne(cmd: string, file: string, cwd: string, t: TestCase): Promise<TestResult> {
  return new Promise((resolve) => {
    const started = Date.now();
    // ponytail: no sandbox (dev only, NODE_ENV !== production); Judge0 isolates untrusted code in real deployments.
    const child = spawn(cmd, [file], { cwd, env: { PATH: process.env.PATH ?? "", NODE_ENV: process.env.NODE_ENV }, stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const cap = (s: string, chunk: Buffer) => (s.length < 64_000 ? s + chunk.toString() : s);
    child.stdout.on("data", (c: Buffer) => (stdout = cap(stdout, c)));
    child.stderr.on("data", (c: Buffer) => (stderr = cap(stderr, c)));
    const timer = setTimeout(() => { timedOut = true; child.kill("SIGKILL"); }, TIMEOUT_MS);
    child.on("error", (e) => { clearTimeout(timer); resolve({ passed: false, stdout, stderr: String(e), time: null, status: "Runner error" }); });
    child.on("close", (code) => {
      clearTimeout(timer);
      const time = (Date.now() - started) / 1000;
      const status = timedOut ? "Time Limit Exceeded" : code === 0 ? (sameOutput(stdout, t.stdout) ? "Accepted" : "Wrong Answer") : "Runtime Error";
      resolve({ passed: status === "Accepted", stdout, stderr, time, status });
    });
    child.stdin.on("error", () => {}); // process may exit before reading stdin
    child.stdin.end(t.stdin);
  });
}
