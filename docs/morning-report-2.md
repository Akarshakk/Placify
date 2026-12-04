# Morning report 2: Phases 7.1–10

All four phases are done and committed on `main`. Nothing was pushed, and `.env.local` is not tracked. Phase 11 was not started. Per-phase detail is in `docs/progress.md`.

| Phase | Status | Commit | Tests at commit |
|---|---|---|---|
| 7.1: Taxonomy fix + storyline | ✅ done | `4967b99` | validate:data ✅ · typecheck ✅ · lint ✅ · test:unit 50/50 · test:rls ALL PASS · test:api 83/83 |
| 8: Eligibility engine (versioned rules, reasons, appeals) | ✅ done | `2e8a7e7` | typecheck ✅ · lint ✅ · test:unit 69/69 · test:rls ALL PASS · test:api 103/103 |
| 9: Drives, applications, offers, approval executors | ✅ done | `9b9cb5b` | typecheck ✅ · lint ✅ · test:unit 71/71 · test:rls ALL PASS · test:api 131/131 |
| 10: Mock Drive + skill quizzes | ✅ done | `9c32d59` | typecheck ✅ · lint ✅ · test:unit 77/77 · test:rls ALL PASS · test:api 164/164 |

New migrations, already applied to the linked project: `0010_drives_workflow.sql` (stage_history trigger, recruiter_feedback, approvals.payload_override) and `0011_quizzes.sql` (quiz_attempts). `src/types/database.ts` was regenerated and the demo DB re-seeded.

Live Gemini calls: 0 in 7.1, 0 in 8, 0 in 9 and 4 in 10. All are cached, so test re-runs cost 0–2 calls.

## Phase 7.1: what you asked me to report

- **Rahul's verified state survives re-seeds.** `npm run seed` now takes a snapshot of his `owner_verified` sources and their evidence before the wipe. It restores both (same ids) after the insert and runs the skill recompute. Last seed: github, leetcode and codeforces plus 14 evidence rows were restored, with 38 skills verified, **SQL verified** (via `db_schema.sql`) and **Docker claimed**. His resume source is not kept.
- **Privacy:**
  - Rahul's resume-import evidence in the DB held your real email and phone number in `meta`. Both are scrubbed, and the cached LLM output for that resume is deleted.
  - The resume extractor no longer asks for email or phone at all.
  - The committed Codeforces fixture held your real name, college and city. These are now blank, and `record:fixtures` blanks them on every recording. Ownership checks always fetch live, so a blank fixture can't cause a false verify.
  - No resume fixture or test file exists, and a scan of tracked files found no other real emails or phone numbers.
- **Taxonomy:**
  - `langchain` was renamed to `llm-orchestration` in place, so DB ids and student rows survive.
  - New skills: `rag`, `vector-databases`, `llm-apis`, `xgboost`, `prisma`, `neo4j`, `gsap`, `nextauth`. SQL now has a `.sql` file rule.
  - `normalizeSkill` strips versions and qualifiers ("Next.js 16" → nextjs, "Gemini 2.0" → llm-apis, "Python 3.11" → python).
  - The 15 new resource links are all on allowed domains and return 200.
- **Storyline:** Rahul's seeded mock is weak on `docker` and `problem-solving`, with an interview Docker score of 35%. **Phase 11 must include a docker project brief** that detects `Dockerfile` / `docker-compose.yml`. This is noted in `docs/progress.md`.
- **Unrequested fix:** `market_trends` gained duplicate rows on every re-seed (1428 rows for 480 distinct). The seed now replaces its own rows.

## MANUAL steps, in order

1. **Get a Judge0 key.** Use RapidAPI "Judge0 CE" or a self-hosted instance, and set `JUDGE0_URL` + `JUDGE0_KEY` in `.env.local` and in Vercel. Until then, coding rounds use the local dev runner (python3/javascript only; no sandbox; production returns 503).
2. **Restart the dev server** (`npm run dev`). New routes and migrations landed and the DB was re-seeded.
3. **Optional demo walk-through on `/dev`:**
   - As `rahul@sie.demo`: **My drives** shows Orbitly ineligible with "CGPA 7.4 < 7.5 (rule v2)". Then **Appeal a decision** with that decision id, **Start mock**, and **Start skill quiz** with `docker`.
   - As `officer@sie.demo`: **Officer: pending appeals**, then resolve the appeal with `POST /api/officer/appeals/:id/resolve`.
4. **Optional review:** the 15 Gemini-generated Docker quiz questions (`GET /api/officer/questions?generated=true` as an officer). They are global and marked `generated: true`.
5. Earlier MANUAL items from `docs/morning-report.md` still apply where not yet done: `CRON_SECRET` in Vercel, and the live hero journey. Your GitHub, LeetCode and Codeforces now show `owner_verified` in the DB, and re-seeds keep that.

To re-run every check:
`npm run typecheck && npm run lint && npm run test:unit && npm run test:rls && npm run test:api`

## Known issues / notes

- **Drive status vocabulary changed.** Seeded `open` is now `published`; readers accept both. New drives start as `draft` and need an active rule before they can be published.
- **The local code runner is not sandboxed.** It runs only when `NODE_ENV !== 'production'` and Judge0 is unset. Treat it as dev-only.
- **Mock attempt state** is a read-modify-write of `mock_attempts.report`. Two simultaneous submissions in the same attempt could drop one. This is fine for a single student's tab and is marked `ponytail:` in code.
- **Appeal overrides are per rule version.** A bulk re-evaluation keeps an override for the same rule (`overridesKept`). A new rule version needs a new appeal.
- **Skill-based re-evaluation** runs after every skill change. It inserts a decision only when the outcome or reasons change, and it notifies the student only when they become eligible.
- **`test:api` has real side effects:**
  - It runs `/api/cron/expire`, as before.
  - It may generate global Docker quiz questions once.
  - It adds two (unapproved, then one approved) interview questions to SIE, which the cleanup deletes.
  - Everything it creates for Rahul (applications, offers, appeals, rule v3, mock/quiz attempts, evidence, skill rows) is removed or restored at the end.
- **A crashed `test:api` run can leave its auto-started `next dev` on port 3000.** If the next run behaves oddly, kill it with `lsof -ti :3000 | xargs kill`.
- **Not covered by SQL RLS tests:** `recruiter_feedback` and `quiz_attempts`. Both have service-role-only writes, and their read policies reuse `is_staff` / own-row checks. API tests cover recruiter access (other drive → 404).
- The `/dev` **Apply to drive** button needs a drive id, which you can copy from **My drives**.
