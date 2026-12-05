// Runs every coding problem's referenceSolution (python3) against its sample + hidden tests.
// Run: npm run validate:coding (exit 1 on any mismatch).
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getStaticData } from "@/lib/static-data";

// Judge-style comparison: ignore trailing whitespace on each line and trailing blank lines.
const norm = (s: string) => s.replace(/\r/g, "").split("\n").map((l) => l.trimEnd()).join("\n").trimEnd();

const dir = mkdtempSync(join(tmpdir(), "placify-coding-"));
const failures: string[] = [];
let runs = 0;

try {
  for (const p of getStaticData().coding) {
    const file = join(dir, `${p.id}.py`);
    writeFileSync(file, p.referenceSolution.code);
    const tests = [
      ...p.sampleTests.map((t, i) => ({ ...t, name: `sample ${i + 1}` })),
      ...p.hiddenTests.map((t, i) => ({ ...t, name: `hidden ${i + 1}` })),
    ];
    let ok = 0;
    for (const t of tests) {
      runs++;
      const r = spawnSync("python3", [file], { input: t.stdin, encoding: "utf8", timeout: 5000 });
      if (r.error || r.status !== 0) {
        failures.push(`${p.id} ${t.name}: ${r.error?.message ?? `exit ${r.status}`} ${r.stderr ?? ""}`.trim());
      } else if (norm(r.stdout) !== norm(t.stdout)) {
        failures.push(`${p.id} ${t.name}: expected ${JSON.stringify(norm(t.stdout))} got ${JSON.stringify(norm(r.stdout))}`);
      } else ok++;
    }
    console.log(`${ok === tests.length ? "✓" : "✗"} ${p.id} ${p.title}: ${ok}/${tests.length}`);
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}

if (failures.length) {
  console.error(`\n✗ ${failures.length}/${runs} test runs failed:\n- ${failures.join("\n- ")}`);
  process.exit(1);
}
console.log(`\n✓ all ${runs} test runs passed`);
