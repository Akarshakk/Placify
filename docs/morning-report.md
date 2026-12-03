# Morning report — overnight run (Phases 5–7)

All three phases are done and committed on `main`, with no push. Phase 8 was not started. Details for each phase are in `docs/progress.md`.

| Phase | Status | Commit | Tests at commit |
|---|---|---|---|
| 5 — Evidence connectors + ownership checks | ✅ done | `23e616c` | typecheck ✅ · lint ✅ · test:connectors 35/35 · test:api 59/59 · test:rls ALL PASS |
| 6 — Verification engine | ✅ done | `f9eca20` | typecheck ✅ · lint ✅ · test:unit 14/14 · test:api 72/72 · test:rls ALL PASS |
| 7 — JD extraction, gap, matching | ✅ done | `bd76253` | typecheck ✅ · lint ✅ · test:unit 21/21 · test:api 83/83 · test:rls ALL PASS · test:connectors 35/35 |

New npm scripts: `record:fixtures`, `test:connectors`, `test:unit` (vitest), `recompute`.
New migrations (already applied to the linked project): `0008_evidence_ingestion.sql`, `0009_verification.sql`. `src/types/database.ts` was regenerated, and the demo DB was re-seeded with the new seed.

## MANUAL steps (in order)

1. **Fix the LeetCode hero handle.** LeetCode reports that `aktheboss` does not exist. Put the real handle in `.env.local` as `HERO_LEETCODE_USERNAME=<handle>` and make the profile public. Then run:
   `npm run record:fixtures && npm run test:connectors`
   The GitHub (`akarshakk`) and Codeforces (`aktheboss`) fixtures were already recorded in `data/fixtures/` and committed.
2. **Check `CRON_SECRET`.** I appended a random `CRON_SECRET` to your `.env.local`, which is gitignored, so the cron routes work locally. Add the same variable in Vercel → Project → Settings → Environment Variables (scheduling the crons is Phase 18).
3. **Run the hero journey on `/dev`.** Start it with `npm run dev`, open `http://localhost:3000/dev` and log in as `rahul@sie.demo`:
   1. **Link GitHub** (OAuth, Phase 4 setup) → **Sync identities**. This flips GitHub to `owner_verified`.
   2. **Claim LeetCode** → paste the shown `QSR-XXXX` into your LeetCode profile's *About me* → **Verify LeetCode**.
   3. **Claim Codeforces** → put the code in *Organization* (Settings → Social) → **Verify Codeforces**.
   4. **Sync all** → the evidence box fills. `GET /api/students/me/skills` should show Python and others as Verified, with explanations.
   - Note: Rahul's seeded github/leetcode/codeforces sources now start `owner_verified=false`, so the verification flips on stage.
4. Optional, to re-run every check:
   `npm run typecheck && npm run lint && npm run test:unit && npm run test:connectors && npm run test:rls && npm run test:api`

## Known issues / notes

- **LeetCode:** no fixture, and live fetch fails until the handle is fixed (step 1). The DP/LeetCode rules are covered by unit tests.
- **Resume / LinkedIn-PDF import** (one Gemini call each, cached by file hash) was not exercised live overnight. The ZIP import, the upload → attestation path, and JD extraction (1 live call) were.
- **Credly's public `badges.json` returned 404** in a probe. Credly usernames are supported, but badge share URLs (`POST /api/students/me/sources/credly/certificates`) are the reliable path.
- **Coursera ownership:** the learner name is scraped from the public page ("Completed by …"). If Coursera changes its markup, certificates come back `valid:false`, which means not verified, never a false verify.
- **GitHub ownership is stamped on evidence at sync time.** After linking GitHub, run Sync so existing repo evidence counts. LeetCode/Codeforces verify re-stamps immediately.
- **`test:api` side effect:** it runs the real `/api/cron/expire`, which marks `expiring_soon` and sends one-time "expires soon" notifications to seeded students whose skills expire within 30 days. This is intended behaviour, and the run is idempotent.
- **Seed:** 15 seeded skill states were corrected to the engine's verdict, mostly DSA umbrella skills that a Codeforces rating ≥ 1200 proves. Seeded explanations come from the real engine.
- **Batch-match timing:** about 1.7 s on the dev server, against a 3 s budget. A cold dev-mode compile of the route can add time on its very first call.
