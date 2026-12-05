// Checks every resources.json URL (HEAD, falling back to GET). Reports only; never fails.
// Run: npm run check:links → data/broken-links.json
import { writeFileSync } from "node:fs";
import { getStaticData } from "@/lib/static-data";

const TIMEOUT_MS = 8000;
const CONCURRENCY = 10;
const HEADERS = { "user-agent": "Mozilla/5.0 (compatible; PlacifyLinkCheck/1.0)" };
// These sites answer bots with 403/429 even though the page exists.
const BOT_PROTECTED = ["leetcode.com", "geeksforgeeks.org", "hackerrank.com"];
const isBotProtected = (url: string, status?: number) => {
  const host = new URL(url).hostname;
  return (status === 403 || status === 429) && BOT_PROTECTED.some((d) => host === d || host.endsWith(`.${d}`));
};

async function probe(url: string): Promise<{ ok: boolean; status?: number; error?: string }> {
  let last: { ok: boolean; status?: number; error?: string } = { ok: false };
  for (const method of ["HEAD", "GET"] as const) {
    try {
      const res = await fetch(url, { method, redirect: "follow", headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) });
      await res.body?.cancel();
      if (res.ok) return { ok: true, status: res.status };
      last = { ok: false, status: res.status };
    } catch (e) {
      last = { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  }
  return last;
}

async function main() {
  const bySkill = new Map<string, string[]>();
  for (const r of getStaticData().resources) bySkill.set(r.url, [...(bySkill.get(r.url) ?? []), r.skillSlug]);
  const urls = [...bySkill.keys()];

  const broken: { url: string; status?: number; error?: string; skills: string[] }[] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (next < urls.length) {
        const url = urls[next++];
        const r = await probe(url);
        if (!r.ok && isBotProtected(url, r.status)) {
          console.log(`✓ ${r.status} ${url} — ok (bot-protected)`);
        } else if (!r.ok) {
          broken.push({ url, status: r.status, error: r.error, skills: bySkill.get(url)! });
          console.log(`✗ ${r.status ?? r.error} ${url}`);
        }
      }
    }),
  );

  broken.sort((a, b) => a.url.localeCompare(b.url));
  writeFileSync("data/broken-links.json", JSON.stringify(broken, null, 2) + "\n");
  console.log(`\nchecked ${urls.length} unique URLs: ${urls.length - broken.length} ok, ${broken.length} broken → data/broken-links.json`);
  if (broken.some((b) => b.status === 403 || b.status === 429)) {
    console.log("note: 403/429 usually means bot protection; open those in a browser before removing them.");
  }
}

main();
