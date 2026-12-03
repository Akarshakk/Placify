# src/lib/connectors
External evidence sources. All HTTP goes through `http.ts` (http_cache table, 10s timeout, 1 retry, fixture fallback from `data/fixtures/<connector>/<handle>.json` on network failure / 403 / 429).
- `github.ts` — public repos via server `GITHUB_TOKEN`: languages, notable files, dependency names, own-commit coherence.
- `leetcode.ts`, `codeforces.ts` — stats + profile text for the QSR bio-code ownership check.
- `credentials.ts` — Credly badges, Coursera certificates (ownership = recipient name match ≥ 0.8).
- `documents.ts` — LinkedIn ZIP/PDF and resume PDF imports (claimed only; PDFs use one cached LLM call).
- `sync.ts` — orchestrator: consent check → connector → evidence upsert (student_id+url) → audit → `onEvidenceChanged`.
