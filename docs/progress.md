# Overnight build progress

## Phase 5 — Evidence ingestion connectors + ownership checks
**Status:** done

**Built**
- Migration `0008_evidence_ingestion.sql`: unique `(student_id, url)` on evidence, `http_cache` (service-role only), evidence `status/attested_by/attested_at`, private Storage bucket `evidence` (10 MB; pdf/png/jpg/zip) with per-student folder policies + `can_read_evidence_file()` for staff.
- Connectors (`src/lib/connectors/`): `http.ts` (cache/timeout/retry/fixture fallback), `github.ts`, `leetcode.ts`, `codeforces.ts`, `credentials.ts` (Credly + Coursera), `documents.ts` (LinkedIn ZIP/PDF, resume PDF), `sync.ts` (orchestrator).
- `src/lib/engines/taxonomy.ts`: `normalizeSkill`, `normalizeSkills`, `skillsInText`, `nameMatch` (token-set ratio), `fileMatches`.
- `src/lib/engines/verification.ts`: `onEvidenceChanged` stub (Phase 6 replaces).
- Ownership: `claimHandle` / `verifyHandle` in `src/lib/sources.ts` (QSR-XXXX bio-codes; verify bypasses cache; flips existing evidence meta.owner_verified).
- Routes: `POST /api/students/me/sync`, `POST /api/students/me/sources/:type/{sync,claim,verify,certificates}`, `POST /api/students/me/import/{linkedin,resume}`, `POST /api/students/me/evidence/upload`, `GET /api/students/me/evidence`, `GET /api/officer/attestations`, `POST /api/officer/attestations/:evidenceId`, `POST /api/cron/sync`.
- `parseUpload()` in `src/lib/api.ts`: multipart + size cap + magic-byte type check (client MIME is not trusted). `withHandler` maps upstream `ConnectorError` → 400/404/422 or 502.
- `src/lib/cron.ts`: `requireCron` (x-cron-secret, timing-safe; 503 if unset). `CRON_SECRET` added to env.ts (optional) and `.env.example`.
- Scripts: `npm run record:fixtures`, `npm run test:connectors`. Fixtures recorded: `data/fixtures/github/akarshakk.json`, `data/fixtures/codeforces/aktheboss.json`.
- Seed: hero Rahul's github/leetcode/codeforces sources start `owner_verified=false`, `ownership_code=null`, `last_synced=null`; seeded DSA evidence URLs get `#<skill>` so `(student_id,url)` is unique.
- /dev page: Sync all, Claim/Verify LeetCode & Codeforces, resume / LinkedIn / evidence uploads, my-evidence box.

**Decisions / deviations**
- Credly + Coursera live in one file `credentials.ts`; LinkedIn + resume in `documents.ts` (spec named separate files; same functions).
- The evidence unique index is non-partial: NULL urls never conflict anyway, and PostgREST `on_conflict` can't target a partial index.
- Credly handle is set via `POST /sources/credly/claim {handle}` (no code; ownership = name match). Coursera has no handle: certificates are submitted as URLs; `sync coursera` re-checks those URLs.
- LinkedIn/resume imports replace the previous import's evidence row (no URL to upsert on).
- Uploads hang off a `manual` source so revoking `manual` consent deletes them. If the student's dept has no dept_coord, officers get the attestation request.
- Single-dump risk = ≤2 own commits and ≥20 KB of code; coherenceScore = 0.5·min(1,commits/20) + 0.5·min(1,days/10).
- I appended a random `CRON_SECRET` to `.env.local` (gitignored) so cron routes work locally.
- `pdf-parse` added to `serverExternalPackages` in next.config.ts.

**Tests**
- typecheck ✅, lint ✅, test:rls ✅ ALL PASS, test:api ✅ 59/59 (16 new Phase 5 checks), test:connectors ✅ 35/35.
- LeetCode live: `aktheboss` → "That user does not exist" (no fixture recorded). GitHub: 12 repos (1 fork skipped). Codeforces: rating 864, 6 contests.
- Resume/LinkedIn-PDF imports not exercised live (each costs one Gemini call); ZIP path and upload/attestation path are covered.

**MANUAL**
1. Fix `HERO_LEETCODE_USERNAME` in `.env.local` (LeetCode says `aktheboss` doesn't exist) and make the profile public; then `npm run record:fixtures`.
2. Set `CRON_SECRET` in Vercel env too (local one was generated).
3. On /dev as rahul@sie.demo: Claim LeetCode → paste the QSR code in LeetCode About me → Verify; Claim Codeforces → put the code in Organization (Settings → Social) → Verify; Link GitHub (OAuth) to flip GitHub owner_verified; Sync all.
