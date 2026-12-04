// Adzuna job ads (only when ADZUNA_APP_ID/KEY are set): India, one query per role, up to 3 pages each,
// same keyword extraction as the CSV import → market_trends source 'adzuna' for the current month.
import { AppError } from "@/lib/api";
import { monthlyDemand } from "@/lib/engines/market";
import { env, integrations } from "@/lib/env";
import { getStaticData } from "@/lib/static-data";
import { fetchJSON } from "./http";

type Ad = { title?: string; description?: string };

export async function fetchAdzunaDemand() {
  if (!integrations.adzuna) throw new AppError(503, "Adzuna is not configured (set ADZUNA_APP_ID and ADZUNA_APP_KEY)");
  const month = new Date().toISOString().slice(0, 7) + "-01";
  const postings: { text: string; month: string }[] = [];
  for (const role of getStaticData().roles) {
    for (let page = 1; page <= 3; page++) {
      const q = new URLSearchParams({ app_id: env.ADZUNA_APP_ID!, app_key: env.ADZUNA_APP_KEY!, results_per_page: "50", what: role.name });
      const r = await fetchJSON<{ results?: Ad[] }>(`https://api.adzuna.com/v1/api/jobs/in/search/${page}?${q}`, { ttlHours: 24 });
      const ads = r.status === 200 ? r.body?.results ?? [] : [];
      postings.push(...ads.map((a) => ({ text: `${a.title ?? ""} ${a.description ?? ""}`, month })));
      if (ads.length < 50) break;
    }
  }
  return { month, postings: postings.length, ...monthlyDemand(postings) };
}
