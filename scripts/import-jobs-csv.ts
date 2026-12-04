// Import a job-postings CSV (e.g. a Kaggle dataset) → monthly skill demand in market_trends (source 'kaggle').
//   npm run import:jobs -- <path.csv> [--title=<col>] [--text=<col,col>] [--date=<col>] [--dry]
// Columns are auto-detected (title / description|skills|requirements / date|posted); flags override. No LLM:
// skills are found by whole-phrase taxonomy names + aliases ("Go" never matches "Google").
import { readFileSync } from "node:fs";
import { config } from "dotenv";
import Papa from "papaparse";
import { isRising, monthlyDemand } from "@/lib/engines/market";

config({ path: ".env.local", quiet: true });

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith("--"));
const flag = (k: string) => args.find((a) => a.startsWith(`--${k}=`))?.split("=").slice(1).join("=");
if (!file) {
  console.error("usage: npm run import:jobs -- <path.csv> [--title=col] [--text=col1,col2] [--date=col] [--dry]");
  process.exit(1);
}

const { data, meta } = Papa.parse<Record<string, string>>(readFileSync(file, "utf8"), { header: true, skipEmptyLines: true });
const cols = meta.fields ?? [];
const find = (re: RegExp) => cols.filter((c) => re.test(c));
const titleCol = flag("title") ?? find(/title|position|job.?name|designation/i)[0];
const textCols = flag("text")?.split(",") ?? find(/desc|skill|requirement|qualification|responsibilit/i);
const dateCol = flag("date") ?? find(/date|posted|created|time/i)[0];
console.log(`columns → title: ${titleCol ?? "-"}, text: ${textCols.join("+") || "-"}, date: ${dateCol ?? "- (all rows = current month)"}`);
if (!titleCol && !textCols.length) throw new Error(`no title/description columns found in: ${cols.join(", ")}; pass --title / --text`);

const thisMonth = new Date().toISOString().slice(0, 7) + "-01";
let undated = 0;
const postings = data.map((r) => {
  const d = dateCol ? new Date(r[dateCol]) : null;
  const ok = d && !Number.isNaN(d.getTime());
  if (dateCol && !ok) undated++;
  return { text: [titleCol && r[titleCol], ...textCols.map((c) => r[c])].filter(Boolean).join(" \n "), month: ok ? d!.toISOString().slice(0, 7) + "-01" : thisMonth };
});
const { rows, totals } = monthlyDemand(postings);
console.log(`${postings.length} postings over ${totals.size} month(s)${undated ? ` (${undated} with unreadable dates → ${thisMonth})` : ""}`);

const bySkill = new Map<string, { month: string; demand_pct: number }[]>();
for (const r of rows) bySkill.set(r.slug, [...(bySkill.get(r.slug) ?? []), r]);
const overall = [...bySkill].map(([slug, s]) => ({ slug, postings: rows.filter((r) => r.slug === slug).reduce((a, r) => a + r.postings, 0), rising: isRising(s) }))
  .map((x) => ({ ...x, pct: Math.round((1000 * x.postings) / postings.length) / 10 })).sort((a, b) => b.pct - a.pct);
console.log("\nTop 20 skills (share of all postings):");
console.table(overall.slice(0, 20).map(({ slug, pct, rising }) => ({ skill: slug, "demand %": pct, rising })));
console.log(`Rising: ${overall.filter((x) => x.rising).map((x) => x.slug).join(", ") || "none (needs ≥ 3 months of data)"}`);

async function main() {
  if (args.includes("--dry")) return console.log("--dry: nothing written");
  const { createAdminClient } = await import("@/lib/supabase/admin");
  const { skillIdMap } = await import("@/lib/skills");
  const ids = await skillIdMap();
  const upserts = rows.map((r) => ({ skill_id: ids.get(r.slug), month: r.month, demand_pct: r.demand_pct, source: "kaggle" })).filter((r) => r.skill_id);
  for (let i = 0; i < upserts.length; i += 500) {
    const { error } = await createAdminClient().from("market_trends").upsert(upserts.slice(i, i + 500), { onConflict: "skill_id,month,source" });
    if (error) throw new Error(`market_trends: ${error.message}`);
  }
  console.log(`upserted ${upserts.length} market_trends rows (source 'kaggle')`);
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
