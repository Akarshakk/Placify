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

## Phase 6 — Verification engine (Claimed / Verified / Expired)
**Status:** done

**Built**
- Migration `0009_verification.sql`: `student_skills.explanation jsonb`, `expiring_soon bool`, `expiry_notified_for timestamptz` (once-per-skill warning marker); `expire_skills()` SQL function (service-role only) for the set-based expiry pass.
- `src/lib/engines/verification.ts` — pure `computeSkills({evidence, existing, skills, now})` implementing every rule in the spec: repo detection (languages ≥5%/≥3 KB, packages, files) gated on owner_verified + coherence (≥3 commits on ≥2 days), single-dump → claimed 0.4 + integrity note, LeetCode tag thresholds (15 → 0.7, 40 → 0.85) and DSA umbrella at 100 solved, Codeforces rating ≥1200 + tag counts ≥10 (CF tags mapped to LeetCode slugs), badge/cert name_match ≥0.8 and not expired, mentor 0.7, mock 0.8 / quiz 0.6 at ≥70%, resume/LinkedIn/self never verify. Confidence = max + repo bonuses (cap 0.9) + 0.05 per extra source type (cap 0.98); expires 12 months after newest qualifying proof; explanation {state, confidence, summary, reasons, evidence[], verified_at, expires_at, integrityNotes}.
- `src/lib/skills.ts` — `recomputeStudentSkills` / `onEvidenceChanged`: loads evidence + rows, writes only changed rows (key-order-insensitive compare; idempotent), skill_state_history per state change, one `skills_recomputed` audit row.
- Hooks: sync (Phase 5), attestation accept, ownership verify, self-claim, and consent revoke (Phase 4 downgrade logic replaced by delete-evidence + recompute with reason "consent revoked"; uploaded files of a revoked manual source are removed from Storage).
- Routes: `GET /api/students/me/skills` (grouped by category + counts), `GET /api/students/me/skills/:slug` (+ history), `POST /api/students/me/skills/claim`, `DELETE /api/students/me/skills/:slug` (self-claimed + still claimed only), `GET /api/officer/students/:id/skills` (RLS-scoped, audited view), `POST /api/cron/expire`.
- `npm run recompute -- --student <email|id> | --all-with-evidence`; `npm run test:unit` (vitest, `tests/unit/verification.test.ts`, `vitest.config.mts`).
- Seed: evidence meta now uses the connector shapes (owner_verified, byTag/acceptedByTag, languages/deps/files + coherence, name_match), and every seeded skill gets its explanation/confidence from the real engine (15 seeded states the engine disagreed with — mostly DSA umbrella skills proven by a CF rating — now follow the engine).

**Decisions / deviations**
- Pure engine stays in `src/lib/engines/verification.ts` (no DB, per CLAUDE.md); the DB wrapper `onEvidenceChanged` moved to `src/lib/skills.ts` (spec said export from the engine file).
- Repo evidence from an unverified GitHub owner gives a claimed-only signal (0.2, "link your GitHub account"); repos with too few commits but not a dump give claimed 0.4 without an integrity note.
- `verified_at` = first time the skill became verified (kept across recomputes).
- LeetCode/Codeforces tag matching also accepts the skill's own slug as a tag (harmless; LeetCode slugs mostly equal skill slugs).
- After linking GitHub via OAuth, existing repo evidence keeps meta.owner_verified=false until the next sync (the sync re-stamps it); ownership verify for LeetCode/Codeforces re-stamps immediately.

**Tests**
- typecheck ✅, lint ✅, test:unit ✅ 14/14, test:rls ✅ ALL PASS, test:api ✅ 72/72 (13 new: attested SQL verified via mentor; Rahul GitHub sync → Python verified with summary; detail with history and GitHub evidence links; claim/delete rules; officer view + cross-college 404; cron expire auth + run), test:connectors ✅ 35/35.
- Recompute is idempotent (second run: changed 0).

**MANUAL**
- None new. (Rahul's skills verify on stage after Link GitHub → Sync all.)

## Phase 7 — JD extraction, roles, gap analysis, explainable matching
**Status:** done

**Built**
- `src/lib/engines/matching.ts` (pure, no LLM): `requirementFromRole`, `requirementFromJd` (seeded and LLM `extracted` share the `[{slug, weight, required}]` shape), `guessRoleSlug`, `match()` (score = verified weight / total weight × 100; matched with confidence + top evidence; unproven = claimed/expired; missing = no row; one-sentence explanation), `risingBoost` (6-month least-squares relative growth, clamped 0..0.5), `prioritySkills`.
- `src/lib/agents/jd-extractor.ts`: one `generateJSON` call → `normalizeJd` (must 1.0 / nice 0.5, unknown names in `unmapped`, branch names → branch codes) → `suggestRule` (Phase 8 grammar: cgpa / active_backlogs / branch clauses; never applied).
- `src/lib/placement.ts`: `upcomingDriveJds` (RLS), `pastHires` (service role, aggregate offers per completed drive, college-scoped), `marketTrends`, `fetchAll` (1000-row paging).
- Routes: `POST /api/officer/jds` (JSON or multipart PDF; officer/college_admin; audited), `GET /api/officer/jds/:id/batch-match` (per batch × branch: students, score ≥ 70, avg, top-5 missing; top 50 students; RLS so dept_coord sees own dept), `GET /api/students/me/gap?role=`, `GET /api/students/me/targets?role=`, `GET /api/students/me/priority-skills?role=`.
- `BRANCHES` moved to `src/types/roles.ts` (shared by the profile form and JD normalization).

**Decisions / deviations**
- Target ordering: upcoming drives for the student's role → other upcoming drives → companies that hired for that role in past (completed) drives; best score first within each tier; max 8. `companies.history` has no per-role data, so "hired for that role" uses completed drives' JDs + offer counts.
- `?role=` defaults to the student's `target_role`, else `sde`; unknown slugs → 400.
- Batch-match covers current students only (`outcome is null`) and loads only the JD's skills (two paged queries, matched in memory).
- Priority "past hires" share is weighted by offers per completed drive of that role.

**Tests**
- typecheck ✅, lint ✅, test:unit ✅ 21/21 (match weighting, unproven vs missing, explanation text, JD normalization + rule draft, extractJd with a fake LLM, priority factors), test:rls ✅ ALL PASS, test:api ✅ 83/83 (11 new: gap, targets → Nimbus first with gap list, priority skills, batch-match CSE row in ~1.7 s, dept_coord CSE-only, cross-college 404s, live JD extraction), test:connectors ✅ 35/35.
- Live LLM calls this phase: 1 (JD extraction; cached in llm_cache afterwards).

**MANUAL**
- None new.

## Phase 7.1 — Taxonomy fix + storyline
**Status:** done

**Built**
- `normalizeSkill` strips versions and qualifiers after an exact lookup misses ("Next.js 16" → nextjs, "Python 3.11"/"python3" → python, "Gemini 2.0 Flash" → llm-apis, "Java 17+" → java). Exact aliases still win first, so "HTML5", "ES6" and "Dynamic Programming" are unchanged. New unit test: `tests/unit/taxonomy.test.ts`.
- `data/skills.json` (169 → 177): `llm-orchestration` (the old `langchain` skill, renamed; aliases langchain/langgraph/langgraph.js/llamaindex), `rag`, `vector-databases` (pinecone/chroma/weaviate/faiss/qdrant/pgvector/milvus), `llm-apis` (gemini api/openai api/google gemini/anthropic api/gemini/openai…), `xgboost`, `prisma`, `neo4j`, `gsap`, `nextauth`. Each one has package/file detect rules. LLM provider SDKs now prove `llm-apis`; `generative-ai` keeps `ai`/`transformers`.
- `sql` gets a `files: [".sql"]` detect rule. Rahul's `db_schema.sql` now verifies SQL.
- Resources: 15 new links, all on allowed domains and all returning HTTP 200. Role weights added (all `required: false`): data-scientist-ml (xgboost, llm-apis, rag, vector-databases, llm-orchestration), fullstack (prisma, nextauth, llm-apis), frontend (gsap), backend (prisma, neo4j, llm-apis), data-analyst (xgboost).
- `load:static` renames the `langchain` DB row in place to `llm-orchestration`, so skill ids and student rows survive.
- Storyline: Rahul's seeded mock now has `weak_topics = ["docker", "problem-solving"]` with interview Docker at 35%. His path therefore starts with a Docker node. Docker stays claimed because his repos have no Dockerfile.

**Re-seed keeps Rahul's real verified state (item 4)**
- `npm run seed` takes a snapshot of Rahul's `owner_verified` sources and their evidence before the wipe. After inserting, it restores both (same ids) and runs `recomputeStudentSkills`. Result after the re-seed: github/leetcode/codeforces and 14 evidence rows restored, 38 skills verified, SQL verified, Docker claimed. His resume source is not owner-verified, so it is not kept.

**Privacy (item 5)**
- Rahul's resume-import evidence in the DB held a real email and phone number in `meta`. Both were scrubbed, and the cached resume LLM output was deleted. The resume extractor no longer asks for email or phone, so they are never extracted, cached or stored.
- `data/fixtures/codeforces/aktheboss.json` held a real name, college and city. These are blanked, and `record:fixtures` now blanks `profileFields` on every recording. Ownership checks always fetch live, so a blank fixture can never cause a false verify.
- No resume fixture or test file exists. A scan of the tracked files found no other real emails or phone numbers.

**Other fix**
- `market_trends` piled up on every re-seed (1428 rows for 480 distinct): the ids shift whenever the RNG sequence changes, so upsert-by-id duplicated rows. The seed now replaces its own `source='seed'` rows. Back to 480.

**Tests**
- validate:data ✅, typecheck ✅, lint ✅, test:unit ✅ 50/50, test:rls ✅ ALL PASS, test:api ✅ 83/83. In test:api, the "github sync → recompute" check no longer requires `skillsChanged > 0`, because Rahul's skills can already be current.

**For Phase 11 (do not forget)**
- `data/project-briefs.json` must include a **docker** brief, e.g. "Containerise one of your projects: Dockerfile + docker-compose.yml", with detect `files: ["Dockerfile", "docker-compose.yml", "compose.yaml"]`. That is the live "new proof" moment: Rahul pushes a Dockerfile and Docker flips from claimed to verified.

**MANUAL**
- None new.

## Phase 8 — Eligibility engine (versioned rules, reasons, appeals)
**Status:** done

**Built**
- `src/lib/engines/eligibility.ts` (pure):
  - Rule grammar as a zod schema `RuleSchema`: `{ all?, any? }`, nestable. Clauses are field ops (`>= <= > < == != in not_in` on cgpa/active_backlogs/past_backlogs/pct_10/pct_12/branch/batch), skill (`verified` + optional `minConfidence`) and `roleMatch { jdId | role, minScore }` (Phase 7 `match()` score).
  - `evaluate(student, skills, rule, version)` returns `{ eligible, clauses[], failed[], inputs }`. Texts read like "CGPA 7.4 < 7.5 (rule v2)", "SQL not verified (rule v2)", "Python verified at confidence 0.6 < 0.7", "Backend match score 45 < 70". `inputs` holds only the values the rule used.
  - Helpers: `ruleLeaves`, `ruleUsesSkills`, `ruleJdIds`, `ruleBatches`.
- `src/lib/eligibility.ts` (DB):
  - `evaluateDrive`: one pass. It loads the students (narrowed by the rule's batch clause, else current students), only the skill rows the rule needs, and prior decisions, each once. It bulk-inserts decisions and returns counts plus gained/lost vs the previous version.
  - `reevaluateStudent`: for published drives whose active rule uses skills.
  - `reasonTexts`, `PUBLISHED`.
- Routes:
  - `GET/POST /api/officer/drives/:id/rules`: the version list, or a new immutable version that becomes `active_rule_id`.
  - `POST /api/officer/drives/:id/evaluate`.
  - `GET /api/students/me/drives`: published and scheduled drives with the latest decision, its reasons, rule version, override flag, appeal and application.
  - `POST /api/students/me/appeals`.
  - `GET /api/officer/appeals?status`.
  - `POST /api/officer/appeals/:id/resolve`: approved inserts a new eligible decision with `inputs.override = {appeal_id, by, comment}`. The student is notified and the action audited.
- Re-evaluation: `recomputeStudentSkills` calls `reevaluateStudent` whenever any skill row changed. This covers every onEvidenceChanged caller. The call is fail-soft (logged) because the skills are already saved.
- The seed uses the real engine for its decisions, so seeded `failed_clauses`/`inputs` have the same shape as live ones (`text` instead of `message`). The JD extractor's suggested rule uses the engine's clause type.
- /dev: My drives, Appeal a decision, Apply to drive (Phase 9), Officer: pending appeals.

**Decisions / deviations**
- Drive status vocabulary: the seed's `open` is now `published` (spec wording). Readers accept both (`PUBLISHED = ["published","open"]`).
- If a student's latest decision for the *same rule* is an appeal override, a bulk re-evaluation keeps it (counted as `overridesKept`). A new rule version needs a new appeal.
- Single-student re-evaluation inserts a decision only when the outcome or reasons change, so there is no decision spam on every sync. It notifies the student when they become eligible.
- A failed `any` group lists every child as a reason. Failed children of an `any` group that passed are not reasons.
- Rule creation is limited to officer/college_admin. dept_coord can read versions and appeals (RLS limits them to their own department).
- Appeals on an eligible decision → 409.

**Tests**
- typecheck ✅, lint ✅, test:unit ✅ 69/69 (19 new: every op, missing facts, skill + minConfidence, roleMatch, nesting any/all, schema validation, helpers), test:rls ✅ ALL PASS, test:api ✅ 103/103.
- The 20 new API checks cover:
  - Rahul ineligible for Orbitly with "7.4 < 7.5". He appeals; a duplicate appeal → 409 and an appeal on an eligible decision → 409. The officer list shows the reasons, the WIT officer gets 404 and a student gets 403.
  - The officer approves: /drives shows eligible via override on v2, the student is notified, and resolving twice → 409.
  - Invalid rule → 400. v3 is created and active; dept_coord sees 3 versions; a skill change re-evaluates Rahul under v3.
  - Evaluate v3 (180 students, about 2.3 s, under the 5 s budget) returns counts and the diff vs v2. The old decision still references v2. dept_coord gets 403 on rule creation and the WIT officer 404.
- Live LLM calls: 0.

**MANUAL**
- None new.

## Phase 9 — Drives, applications, offers, approval executors
**Status:** done

**Built**
- Migration `0010_drives_workflow.sql` (applied):
  - `applications.stage_history jsonb` (backfilled), kept by a trigger that appends `{stage, at, by: auth.uid()}` on every stage change by any writer. Students can only update `stage`, yet their withdraw/re-apply is still recorded. A writer that sets `stage_history` explicitly (restores) is left alone.
  - `recruiter_feedback` (RLS: staff and the owning recruiter read; writes are service-role only, after an access check).
  - `approvals.payload_override`.
- Officer drive routes: `POST /api/officer/drives` (creates a draft; company/JD must belong to the college), `PATCH /:id`, `POST /:id/publish` (needs an active rule; evaluates it if never evaluated, then notifies the currently-eligible students), `POST /:id/complete`, `POST /:id/stage {application_ids, stage}`, `POST /api/officer/applications/:id/offer {ctc_lpa}`.
- Student routes:
  - `POST /api/students/me/drives/:id/apply`: drive published, latest decision for the **active** rule eligible, else 403 with reasons. A withdrawn application is re-opened; a duplicate → 409.
  - `POST /:id/withdraw`: only from `applied`.
  - `POST /api/students/me/offers/:id/respond {accept}`: accept sets `outcome=placed` and `ctc_lpa`.
  - `GET /api/students/me/drives` now includes stage_history and the offer.
- Shortlisting agent `src/lib/agents/shortlist.ts`:
  - Pure `rankApplicants`: score desc, then more verified required skills, then mean confidence.
  - `proposeShortlist` → one `shortlist` approval `{drive_id, students:[{id,name,score,reasons}], method:"explainable match score; no hidden factors"}`, plus warnings for applicants no longer eligible.
  - `executeShortlist`: the officer's `payloadOverride.students` replaces the list; the drive id always comes from the proposal. Only `applied` applications move. The executor notifies students, audits, then calls `fairnessCheck` (`src/lib/fairness.ts` stub for Phase 14).
- `POST /api/approvals/:id/decide` accepts an optional `payloadOverride` (stored on the approval; 400 with a rejection).
- `src/lib/executors.ts`: a `Record<ApprovalType, executor | null>` registry. `shortlist` is wired; `risk_flag` (P12), `slot_allocation` (P16), `fairness_review` (P14) and `eligibility_override` are typed nulls, so a new type can't be forgotten. It moved out of approvals.ts.
- Recruiter: `POST /api/recruiter/applications/:id/feedback {round, rating 1-5, comment}`. Without approved `recruiter_access` to that drive → 404.
- Seed: the shortlist approval uses the new payload shape; seeded applications get a realistic `stage_history` (applied → … → final stage spread between created/updated, for time-to-shortlist).

**Decisions / deviations**
- New drives start as `draft`; publish requires an active rule (409 otherwise). Students can't read `offers` under RLS, so offer reads/responses use the service role after an ownership check.
- Round types follow the spec (`aptitude|coding|interview|gd|hr`). Seeded drives keep their older `test` round type.
- Stage moves skip `withdrawn`/`offer` applications and report them as skipped. An offer can't be made on a withdrawn, rejected or already-offered application.
- I added no RLS SQL test for `recruiter_feedback`: it has no client write path, and the staff read policy reuses `is_staff`.

**Tests**
- typecheck ✅, lint ✅, test:unit ✅ 71/71 (+2 ranking/tie-break/filters/reasons), test:rls ✅ ALL PASS, test:api ✅ 131/131.
- The 28 new API checks cover:
  - Apply: blocked when ineligible (403 with "7.4 < 7.5"); works when eligible; twice → 409; withdraw/re-apply; stage_history `applied,withdrawn,applied` with `by`=Rahul.
  - Shortlist: a student can't propose (403). The proposal ranks every applicant with reasons. Approving with an edited list of 2 shortlists exactly those 2, the rest stay applied, and the override is stored.
  - Interview stage and recruiter feedback (own drive 201, other drive 404, student 403).
  - Offer → 201, a second offer → 409, and /drives shows it. Another student responding → 404. Rahul accepts → placed at 9.5 LPA; responding twice → 409.
  - Drive lifecycle: create draft, PATCH, publish without rule → 409, publish → notified = eligible count, complete; apply to a completed drive → 409; the WIT officer → 404.
- The cleanup restores Nimbus applications, Rahul's outcome and the test drive (verified after the run).
- Live LLM calls: 0.

**MANUAL**
- None new.

## Phase 10 — Mock Drive (aptitude, machine test, AI interview, report) + skill quizzes
**Status:** done

**Built**
- `src/lib/judge0.ts`, `runCode({language, source, tests})`:
  - With Judge0 configured: batch submissions, base64, polled with backoff. Uses RapidAPI headers when the URL is on rapidapi.com, else `X-Auth-Token`.
  - **Not configured and not production:** a local dev runner (temp dir, 5 s per test, minimal env, python3/node only; cpp/java → 400), flagged `runner:'local-dev'`.
  - Production without Judge0 → 503 "code runner not configured".
- `src/lib/engines/mock.ts` (pure):
  - `drawAptitude`: 10 per topic, 3/5/2 difficulty mix; fresh questions are preferred over the previous attempt's before the mix is topped up.
  - `pickFresh`, `gradeAptitude` (per topic % and per subtopic counts), `codingMarks` (10 × passed/total, nearest 0.5), `interviewMarks` (0–3 → 4), `isLate`.
  - `buildReport`: rounds; weakTopics = skill slugs below 60% (aptitude topics → `aptitude-*`, coding tags, interview topics); marksLost lines ("Lost 2 marks on Percentages questions", "Failed 3 hidden tests on Problem 2 (…)", "1 interview question not answered (4 marks)"); per-skill `skillScores`.
- `src/lib/mock.ts` (DB): all writes and grading use the service role with ownership checks; students read via RLS. The draw and round state live in `mock_attempts.report` while in progress.
- Student routes under `/api/students/me/mock`:
  - `POST /start {role?}`: 30/2/5 draw avoiding the previous attempt; safe content only.
  - `GET /` (history), `GET /:id`.
  - `POST /:id/round/:name/start`: a server-side clock (aptitude 30, coding 60 min; late = graded and flagged).
  - `POST /:id/aptitude/submit`.
  - `POST /:id/coding/:qid/run` (samples, outputs shown) and `/submit` (hidden tests, pass/fail labels only, best submission counts).
  - `POST /:id/interview/:qid/answer`: one `generateJSON` per answer, cached by hash of question + answer.
  - `POST /:id/complete`: report, a one-sentence LLM summary (cached, falls back to a deterministic line), one `mock` evidence row `meta.skillScores`, then recompute and audit.
- Skill quizzes:
  - Migration `0011_quizzes.sql` (applied) adds `quiz_attempts` (RLS: own and staff read; service-role writes; row-change audit trigger).
  - `POST /api/students/me/quiz/start {skill}` reuses ≥ 10 bank MCQs (aptitude-quant/logical/verbal map onto the 50-question bank topics). Otherwise ONE LLM call creates 15, stored global, approved, `content.generated=true`, keys in `question_secrets`.
  - `POST /quiz/:id/submit`: ≥ 70% → `quiz` evidence → recompute. It returns per-question correctness only, never the key.
- Officer:
  - `GET/POST /api/officer/questions`: college questions with keys (`?generated=true` lists generated global quiz questions for review); POST is validated with the bank's zod schemas and split into content and secret.
  - `PATCH /api/officer/questions/:id`: own college only; the global bank is read-only.
  - `POST /api/officer/questions/generate-interview {role, count}`: one LLM call, stored `approved=false`.
  - `GET /api/officer/mock/reports?batch&role` and `GET /api/officer/mock/reports/:studentId` (audited; in-progress attempts hide their state).
- The verification engine also reads `meta.skillScores` (it previously read `scores` / `skill+score`).
- /dev: start mock, history, complete, start quiz, officer reports.

**Decisions / deviations**
- **Judge0 is not configured**, so the documented local dev runner is used (python3/javascript). It has no sandbox; this is marked `ponytail:` in code and refused in production.
- Served questions use the DB UUID as `id`; the bank's own id is `ref`. Two bugs found this way were fixed: a spread order let the bank id shadow the UUID.
- Interview questions are drawn for variety: distinct topics first. Coding problems come from the role's `roles` list, then problems matching the role's coding tags.
- Quiz attempts got their own table instead of overloading `mock_attempts`.
- Generated quiz questions are global (`college_id null`) per spec, so a reviewing officer can list them but not edit them. An "unapprove global" path is left for later.
- `report.state` is read-modify-write (`ponytail:` note): two simultaneous submissions in one attempt could drop one. That is fine for a single student's tab.

**Tests**
- typecheck ✅, lint ✅, test:unit ✅ 77/77 (+6: marks rounding, interview scaling, late flag, aptitude grading, draw mix + freshness, report weak topics/marks lost/skill scores), test:rls ✅ ALL PASS, test:api ✅ 164/164.
- The 33 new API checks cover:
  - Content safety: no answer keys in start or in-progress responses.
  - Round order: 409 before a round starts; the 30-min deadline.
  - Aptitude graded server-side (10/30, quant 100%).
  - The reference solution passes the samples on the local runner, and java → 400. The reference scores 10 marks with labels only; a wrong submission gets partial marks.
  - Interview graded (live). Another student → 404.
  - Complete: a report with weakTopics/marksLost/summary (live); mock evidence with skillScores; mock ≥ 70% verifies aptitude-quant; completing twice → 409.
  - Officer reports and the WIT 404.
  - A Docker quiz is generated (live, first run only); 80% → quiz evidence → Docker verified. The cleanup restores Rahul, so Docker stays claimed for the Phase 11 storyline.
  - Officer question create/list/key split and student 403. Generate-interview (live) → approved=false → approve. Global bank PATCH → 404.
- Live LLM calls this phase: 4 (interview grade, summary, quiz generation, interview generation). All are cached, so re-runs cost 0–2.

**MANUAL**
- **Get a Judge0 key** (RapidAPI "Judge0 CE" or self-hosted) and set `JUDGE0_URL` + `JUDGE0_KEY` in `.env.local` and Vercel. Until then, coding rounds run on the local dev runner (dev only; production returns 503).
- Optional: review the 15 generated Docker quiz questions (`GET /api/officer/questions?generated=true`).

## Fix — latest decision + test isolation for the hero
**Status:** done

- **Root cause of "appeal approved but Orbitly still ineligible":** test leftovers, not the read path.
  - The Phase 8 test cleanup deleted the override decision (created during the test), but not the appeal.
  - The appeal references the *original seeded* v2 decision, so nothing cascaded. Each run left an orphaned "approved" appeal with no override decision (8 had piled up on Rahul).
- `GET /api/students/me/drives` now picks the latest decision per drive explicitly (newest first, first one wins). It attaches the newest appeal on *any* of the drive's decisions; before, after an override, the appeal vanished because it hangs off the original decision. Apply already used `order(created_at desc).limit(1)` and is now covered by a test.
- New test-only student **`apitest@sie.demo`** ("API Test Student", CSE 2027, CGPA 7.4, no backlogs, so its eligibility mirrors Rahul's). The seed keeps it, like the hero, out of seeded applications, appeals, the shortlist approval and past placements.
  - Every mutating flow in Phases 8–10 now runs as the tester: appeals, rule v3 re-evaluation, applications, shortlist, offers, mock, quiz.
  - The tester is snapshot-restored at the end.
  - Phase 5–6 connector checks still use Rahul's real handles and were already snapshot-restored.
- `test:api` captures Rahul's `/drives` plus his appeal, application, mock, quiz, decision, notification and evidence counts before the run, and asserts they are identical after cleanup.
- Rahul's leftovers (8 approved appeals) were wiped by a re-seed. His verified proof was restored by the seed's snapshot.

**Tests:** typecheck ✅, lint ✅, test:unit ✅ 77/77, test:rls ✅, test:api ✅ 168/168 twice in a row. Rahul's `/drives` JSON had the same md5 before, between and after the two runs.

## Demo pre-flight checks (run before every demo)
- [ ] Rahul: Orbitly ineligible ("CGPA 7.4 < 7.5 (rule v2)"), **no appeal**; **no applications**; **1 seeded mock attempt** (weak: docker, problem-solving).
- [ ] Rahul: SQL verified, Docker claimed; GitHub/LeetCode/Codeforces `owner_verified`.
- [ ] Nobody uses `apitest@sie.demo` on stage: it is test-only.
- If any check fails: `npm run seed` (Rahul's verified proof survives re-seeds).

## Phase 11 — Personal learning path (tasks that create new proof)
**Status:** done

**Built**
- `data/skill-prereqs.json` (prerequisite → skills it unlocks) and `data/project-briefs.json` (48 briefs keyed by skill slug: title, brief, acceptance, detect). `docker` detects `["Dockerfile"]`, `sql` detects `[".sql"]`. Both are zod-validated through `static-data.ts` (and so by `validate:data`).
- `src/lib/engines/learning-path.ts` (pure):
  - `rankSkills`: priority = roleWeight × gapSeverity (missing 1.0, unproven 0.7, expiring 0.5, weak-topic bonus +0.3) × (1 + market rising boost). A weak mock topic outside the role gets weight 0.5. Max 8 nodes, then reordered so prerequisites come first.
  - `buildTasks`: study (curated resource), practice (a `practice` resource if any), project (from the brief) or quiz when there is no brief, and a final mock retake.
  - `toGraph`: React Flow `{nodes:[{id,type,position,data}], edges}`.
  - `checkBrief`: says what is missing ("No Dockerfile found").
- `fetchRepo(owner, repo)` in the GitHub connector: one repo, fresh (bypasses the http_cache read). The per-repo detail logic is shared with the full sync. Outside production, a recorded fixture at `data/fixtures/github-repo/<owner>__<repo>.json` wins (`ponytail:` note).
- `src/lib/learning-path.ts`: generate (older paths for the role are archived), read with live statuses (a skill node is `verified` when the skill is verified), complete tasks, officer summary. Every write is audited.
- Routes:
  - `GET /api/students/me/path?role`: built on first read; legacy seeded graphs are rebuilt once.
  - `POST /api/students/me/path/regenerate?role` → 201.
  - `POST /api/students/me/path/tasks/:id/complete { repo_url? }`. Study/practice are self-marked, and the response says they don't verify anything. Project: the repo must belong to the student's linked, owner-verified GitHub handle (403 otherwise, 409 when not linked), must not be a fork, and must match the brief (422 with what's missing). It then upserts repo evidence, recomputes skills and links the evidence. Quiz: needs a passing quiz evidence row for the skill. Retest: needs a mock completed after the path was created.
  - `GET /api/officer/paths/summary?batch`: completion quartiles, average %, top unfinished proof skills (dept_coord sees own department).
- Seed: paths come from the real engine. RNG draws are kept, so drives, fairness and outcomes are unchanged. After restoring Rahul's proof, his path is regenerated from his real skills: backend, with a Docker node (claimed, weak in mock) and its Dockerfile project.

**Tests:** typecheck ✅, lint ✅, test:unit ✅ 82/82 (+5: ranking/severity/weak bonus, market boost, prereq order, tasks + graph, brief checks), test:rls ✅ ALL PASS, test:api ✅ 182/182.
- The 14 new API checks cover:
  - Rahul's path has the Docker node, a Dockerfile project task and the retake milestone (read-only).
  - The tester (a completed mock weak on Docker inserted by the test) regenerates a devops path.
  - Study task note; another student → 404; no repo_url → 400; someone else's repo → 403.
  - A fixture repo without a Dockerfile → 422 "No Dockerfile found". The fixture repo with one → done, evidence, Docker verified; twice → 409.
  - The officer summary works; a student gets 403.
- Live LLM calls: 0.

**MANUAL**
- None.

## Phase 12 — Predictive placement agent (explainable logistic regression)
**Status:** done

**Built**
- `src/lib/engines/risk.ts` (pure):
  - Training pieces: seeded PRNG, standardize, L2 logistic regression by batch gradient descent (zero init, so it's deterministic), stratified 80/20 split, AUC (rank-sum), Brier, 5 calibration bins.
  - Prediction: `predict` gives probability, band and per-feature contribution (coef × z); `band` is High < 0.4, Medium 0.4–0.65, Low > 0.65.
  - `reasons` gives the top 3 negative contributions in plain words, never "failing".
  - `forecast` is the mean probability with a deterministic bootstrap 90% interval.
- `npm run train:risk` (`scripts/train-risk.ts`) → `ml/risk_model.json` with version, features, means/stds, coefficients, metrics, and note "Trained on synthetic demo data; retrain on the college's real history at pilot". On the seed data: **AUC 0.779, accuracy 0.817, Brier 0.152** (180 held-out rows). The script exits non-zero if AUC ≤ 0.7.
- `ml/train_risk.py`: an optional scikit-learn cross-check, not used at runtime.
- `src/lib/risk.ts`:
  - `featuresFor` bulk-loads a batch in a few chunked queries:
    - coverage = Phase 7 match score for the target role;
    - mock average and the trend between the last two attempts;
    - completion of the latest active path;
    - days since the newest evidence;
    - shortlist rate over decided applications.
  - A missing feature is imputed with the model mean, so it never becomes a reason.
  - `runRisk`: scores the batch's **unplaced** students, replaces un-notified scores, proposes **one** `risk_flag` `{batch, forecast, interval, highRisk:[{student_id,name,branch,prob,reasons}], model_version, note, method}`, audited as the agent.
  - `executeRiskFlag` (registered in `executors.ts`) stamps `approval_id` + `notified_at` only for the approved list (`payloadOverride.highRisk` replaces it) and sends a gentle notification linking to `/student/targets`.
- Migration `0012_risk_rls.sql` (applied): students read their own `risk_scores` only when `notified_at is not null`. Staff access is unchanged; writes are service-role only.
- Routes:
  - `POST /api/officer/risk/run {batch}` (officer/college_admin) → 201.
  - `GET /api/officer/risk?batch`: forecast, interval, bands, latest score per student with reasons, model version.
  - `GET /api/officer/risk/model`: the model card.
  - `POST /api/officer/students/:id/mentor {mentor_id|null}`: the mentor must be staff of the same college; audited, and the student is notified.

**Decisions / deviations**
- The officer's edited list may also *add* a student who was scored in the same run (a human judgment), not only remove students. Scores from other runs are never touched.
- Placed / higher-studies students are not scored.
- No student-facing risk route was added: RLS already allows the read after approval. The gap report is what the notification links to.

**Tests:** typecheck ✅, lint ✅, test:unit ✅ 88/88 (+6: AUC, training sign recovery, stratified split, imputation, reasons/bands, forecast), test:rls ✅, test:api ✅ 196/196.
- The 14 new API checks cover:
  - Student 403. The run creates exactly one pending `risk_flag` with forecast/interval/≤3 reasons/synthetic note, and no reason says "failing".
  - **RLS:** the tester's stored score is invisible to the tester before approval. After approval with an edited list containing only the tester, the tester sees it and got one gentle notification, and nobody else was stamped.
  - Officer list and model card (AUC > 0.7). Mentor assignment, a cross-college mentor → 400, the WIT officer → 404.
- Run time for 170 students is about 3 s. Live LLM calls: 0.

**MANUAL**
- Optional: `python3 ml/train_risk.py` (needs pandas + scikit-learn) to cross-check coefficients.
- Retrain on the college's real history at pilot (`npm run train:risk` after replacing `ml/training_data.csv`).

## Phase 13 — Industry skill-gap agent + workshops
**Status:** done

**Built**
- Migration `0013_market_workshops.sql` (applied): a unique key on `market_trends (skill_id, month, source)`, so imports upsert (duplicates removed first), and `workshops.batch` + `workshops.branch`.
- `src/lib/engines/market.ts` (pure):
  - `extractSkills` reuses the taxonomy's whole-phrase name/alias matcher (no LLM). "Go" ≠ "Google", "JavaScript" ≠ "Java", and one false friend, "go-to-market", is stripped (`ponytail:` note).
  - `monthlyDemand` gives the share of each month's postings mentioning a skill.
  - `blendDemand`: 0.5 JD share + 0.3 Adzuna + 0.2 trend, redistributing missing weights.
  - `isRising` means the last-6-month growth is ≥ 10%.
  - `scan` sorts by criticality = gap × demand × studentsAffected.
- `npm run import:jobs -- <csv> [--title= --text= --date= --dry]` (`scripts/import-jobs-csv.ts`):
  - Auto-detects the title / description|skills|requirements / date columns; flags override them.
  - Upserts `market_trends` with source `kaggle`, then prints the top 20 skills and the rising ones.
  - Tested on `data/fixtures/jobs/sample.csv`: idempotent (24 rows after 2 runs). Those rows were removed afterwards, so the seed trends remain the market signal.
- `src/lib/connectors/adzuna.ts`: country `in`, one query per role, ≤ 3 pages, the same extraction → source `adzuna` for the current month.
  - `POST /api/officer/market/refresh` returns **503** until `ADZUNA_APP_ID/KEY` are set (they're placeholders now).
- `src/lib/market.ts`, behind `POST /api/officer/market/scan {batch}` (officer/college_admin/dept_coord; dept_coord = own branch):
  - Demand uses this season's JDs (last 180 days), the latest Adzuna value, and the Kaggle trend if present for the skill, else the seed trend. Supply = % of the unplaced cohort with the skill Verified.
  - Officers are notified for gap ≥ 25, deduped per title per week.
  - It returns up to 5 workshop suggestions with reasons and is audited as the agent.
- Workshops:
  - `POST /api/officer/workshops {skill,title,date,batch,branch?}` stores `before_pct` = % of the cohort NOT verified.
  - `GET` returns each workshop with `after_pct`: a recorded value wins (`after_source:'recorded'`), else it's computed live. It also returns `delta` and a summary line.
  - The seeded SQL Bootcamp now carries its cohort (CSE 2027).

**Seed numbers (batch 2027, 149 unplaced):** Docker 39% demand vs 8.1% verified → gap 30.9, rising. SQL Bootcamp: 60% → 25%.

**Decisions / deviations**
- The seeded bootcamp's 60 → 25 is a *recorded* after value. Live data still shows SQL weak across CSE/IT (the Phase 7.1 storyline), so a live number would contradict it.
- Kaggle beats the seed series per skill once imported. Adzuna is used only for its latest month.

**Tests:** typecheck ✅, lint ✅, test:unit ✅ 92/92 (+4: aliases/word boundaries, monthly shares, blending/redistribution, rising + criticality), test:api ✅ 207/207.
- The 11 new API checks cover:
  - Student 403. Docker gap ≥ 25 and rising, criticality order and suggestions, officers alerted, the second scan deduped. dept_coord scan = CSE only.
  - SQL Bootcamp 60 → 25; workshop create (before = 100 − supply) with live after/delta; WIT isolation; Adzuna 503.
- Live LLM calls: 0.

**MANUAL**
- **Kaggle CSV:** download a job-postings dataset (e.g. "LinkedIn Job Postings" or "Naukri jobs"), then run `npm run import:jobs -- path/to/file.csv` (add `--dry` first to check the detected columns).
- **Adzuna (optional):** create a free app at developer.adzuna.com, set `ADZUNA_APP_ID` + `ADZUNA_APP_KEY`, then `POST /api/officer/market/refresh`.

## Phase 14 — Fairness check (four-fifths impact ratios)
**Status:** done

**Built**
- `src/lib/engines/fairness.ts` (pure):
  - `impactTable` gives per-group n / selected / rate / impactRatio = rate ÷ best rate.
  - Suppression: n < 10 or < 2% of the pool ("insufficient data"), never flagged.
  - Flagged when the ratio is < 0.8, with a two-sided Fisher exact p-value.
  - Gender×category is reported only when every cell has n ≥ 10. Only consenting students count for gender/category, and consent coverage is reported.
  - `METHODOLOGY` text: 29 CFR 1607.4(D), NYC LL 144, EU AI Act; consent, aggregate-only, never a model input; a flag is a prompt for review. It's returned with every result.
  - `flagKeys` gives stable flag ids.
- `src/lib/fairness.ts` (replaces the Phase 9 stub):
  - Bulk loads applications, decisions, offers, students and college tiers.
  - Stages:
    - eligible: pool = latest decision per student. Branch is skipped here because it's an explicit rule criterion.
    - shortlisted: pool = non-withdrawn applicants.
    - offered: pool = those who reached the shortlist.
  - `fairnessSummary`: worst ratio per attribute per drive + flag counts.
  - `universityFairness`: college-tier comparison (shortlisted/offered) + per-college counts, aggregates only.
  - `fairnessCheck` (the hook) proposes ONE `fairness_review {drive_id, flags, flagKeys, newFlags, methodology}`, only when a flag appears that no earlier review of that drive raised. It runs fail-soft after the shortlist executor **and after an offer is recorded** (the offer response now also carries `fairness`, an added field).
  - `executeFairnessReview` (registered) audits the officer's acknowledgement note and changes no selections.
- Routes:
  - `GET /api/officer/fairness?drive_id` (officer/college_admin)
  - `GET /api/officer/fairness/summary`
  - `GET /api/university/fairness` (univ_admin)
- Seed: the "Kavach Fintech – Analyst" drive now shortlists women at ~0.5× the men's rate inside each category (shortlist share 0.43), with no withdrawals on that drive. The random draw is kept, so every other dataset is unchanged; `ml/training_data.csv` and `docs/demo-logins.md` are byte-identical.
  - Result: M 30/58, F 9/32 → **gender impact ratio 0.54** (flagged); category min/max 0.90 (not flagged).

**Decisions / deviations**
- Branch and tier use every student. Only gender/category, the sensitive attributes, are consent-gated.
- dept_coord gets 403: fairness spans branches, so it's for officers/admins.
- A fairness review is acknowledge-only. A note is expected; it isn't enforced, because an executor runs after the decision is stored.

**Tests:** typecheck ✅, lint ✅, test:unit ✅ 98/98 (+6: ratios + p-value, suppression, consent gating, intersectional rule, fair vs unfair + keys, Fisher exact), test:rls ✅, test:api ✅ 219/219.
- The 12 new API checks cover:
  - Kavach Analyst: gender F flagged at 0.54 with a p-value, category not flagged, methodology + consent coverage.
  - The fair drive (Kavach – Software Engineer) has no gender/category flags.
  - Role/tenant isolation, summary, university tier view with no student rows.
  - The hook proposes one review, then none on a re-run. Acknowledging leaves applications identical.
- The Phase 9 cleanup now also removes fairness reviews raised by the shortlist/offer hooks.
- Live LLM calls: 0.

**MANUAL**
- None.

## STEP 2 — Test isolation
**Status:** done

**Problem**
test:api left junk on demo accounts: Rahul's LeetCode handle became quasar_test_handle, an "api-test" mentor upload was left on Rahul, the "api-test drive" stayed behind, and coord.cse could be stuck in MECH after a failed run. It also mutated the real seeded Nimbus drive.

**Built**
- Test accounts:
  - Every mutating flow now runs as `apitest@sie.demo`, plus a new test-only `coord.test@sie.demo` (dept_coord, dept TEST, owns no students).
  - The seed creates coord.test last, so no other seeded data shifts; it's listed in demo-logins as TEST-ONLY.
  - Rahul and coord.cse are only *read*.
- Phases 8/9 run on `[TEST] Backend Developer` / `[TEST] Software Development Engineer`: copies of the seeded Nimbus/Orbitly drives made through the API (same company, JD and rule versions). They're published without the fan-out, so no student notifications go out. The drive-lifecycle test uses `[TEST] lifecycle drive`.
- `scripts/test-cleanup.ts` (`npm run test:cleanup`, ~5 s, idempotent, no re-seed) removes:
  - `[TEST]` drives with their applications, offers, feedback, appeals, decisions, rules and recruiter access
  - "api-test upload…" evidence plus its storage files and mentor attestations, then recomputes those students' skills
  - test JD, question, workshop and notifications
  - the tester's rows created since the run started (or since the last seed)
  - It also resets the coord depts and Rahul's handles to their known values.
- Snapshot + teardown:
  - test:api writes `.test-snapshot.json` (gitignored) at start: the tester's student row, sources, evidence and skills, Rahul's sources, and the coordinator depts.
  - The teardown runs per-test cleanups, then `cleanupTestArtefacts(snapshot)`, which also removes agent output created during the run.
  - It fires on normal end, `finally`, SIGINT, SIGTERM, uncaughtException and unhandledRejection.
  - After a `kill -9`, `npm run test:cleanup` restores from the leftover snapshot file.
- Hero guard: a before/after comparison, run after teardown, of:
  - Rahul's sources (handle, owner_verified, consent)
  - his evidence, applications, appeals, mocks, quizzes, decisions, notifications and paths counts
  - every skill state
  - his `/api/students/me/drives` response
  - coord.cse's dept
  - Any diff fails the run and prints a loud "HERO STATE CHANGED".
- `DEMO_FREEZE=1` → test:api exits with code 2 before touching anything.

**Found + fixed on the way**
- 9 "api-test" uploads had survived reseeds on other students. They were removed and the students reseeded clean; no skill rows point to deleted evidence any more.
- The cleanup markers match only the exact test titles ("api-test upload", "api-test drive", "[TEST]").

**Verification**
- test:api run 1: 219/219.
- test:api run 2: 219/219, hero guard PASS, and **zero diff** in row counts across 20 tables, coordinator depts, and Rahul's/tester's sources.
- A run interrupted with Ctrl-C after 45 s: teardown ran, exit 130, zero diff.
- typecheck ✅, lint ✅, unit 98/98 ✅, rls ✅.

## STEP 3 — Flaky network
**Status:** done

**Built**
- `src/lib/supabase/fetch.ts` — `resilientFetch`, used by every server-side Supabase client:
  - `createAdminClient`, `createUserClient` (bearer + cookie), `src/proxy.ts`, and test:api's clients.
  - Requests safe to repeat get an 8 s AbortController timeout per attempt and up to 3 retries with jittered exponential backoff (~250 ms / 500 ms / 1 s) on network errors, timeouts and 502/503/504. Safe to repeat means GET/HEAD, PostgREST upserts (`Prefer: resolution=merge-duplicates`) and read-only RPCs (`verify_audit_chain`).
  - Plain inserts, updates, deletes and write RPCs get one attempt and no timeout, so a write is never duplicated.
  - The teammate's browser clients are untouched.
  - 4 unit tests cover this.
- `src/lib/cache.ts` — a 15-line in-process TTL cache with keys `<college_id>:<what>`; failures aren't cached.
  - Cached: the student drive list (30 s), `upcomingDriveJds` (30 s) and `pastHires` (60 s), all per college.
  - Student drive RLS is college-wide, so every student of a college gets the same list.
  - `forgetCollege()` runs on every officer drive write (create, patch, complete, rules) and in `evaluateDrive` (publish/evaluate), so officers' changes show at once.
  - `ponytail:` in-process only; a write made on another instance shows up after the TTL.
  - skills and roles were already in memory (`skillIdMap`, `getStaticData`).
- Parallel queries:
  - `/students/me/targets`: role, skills, upcoming and past hires now load in one `Promise.all` (was 4 sequential awaits).
  - `/students/me/drives`: offers + appeals load in parallel.
  - `/api/me` and `priority-skills` were already parallel; skills and the mock report are a single query each.
- reset:demo / seed: when `SUPABASE_DB_URL` is set (postgres.js over the pooler):
  - **One transaction** holds `admin_reset_demo()`, audit triggers off, all 26 tables, the drive→rule links, the hero proof restore, triggers back on, and both SEED audit rows.
  - Each 2,000-row chunk is one statement: `insert … select … from jsonb_populate_recordset(null::table, $1)`. Rows are grouped by key set so missing keys keep column DEFAULTs.
  - A dropped connection rolls everything back and the whole load is retried (max 3 attempts), so a half-seeded demo can't happen.
  - Existing auth users are reused (unchanged). The summary counts are one SQL query instead of 45 REST count calls.
  - Each step logs its time when it's over 300 ms.
  - Without `SUPABASE_DB_URL` the old REST path still runs.

**Timings**
| | before | after |
|---|---|---|
| reset:demo, good network | 36.1 s (REST inserts ≈ 25 s, 60+ calls) | **28.0 s** (bulk load 21.2 s, one transaction) |
| reset:demo, teammate's flaky network | 220 s | not measured here: one connection plus retries instead of ~100 REST calls that each could stall |
| GET /students/me/targets (Rahul, 3 calls) | 1655 / 1347 / 1316 ms | 956 / 659 / 619 ms |
| GET /students/me/priority-skills | 956 / 1095 / 996 ms | 766 / 739 / 774 ms |
| GET /students/me/drives | 1091 / 1127 / 930 ms | 985 / 841 / 1150 ms (noisy; auth dominates) |

- The rest of the per-request time is the Supabase Auth round trip in `getAuthContext`.
- The biggest remaining seed step is `student_skills` (3,009 rows of ~1 KB explanations, ≈ 7.8 s): it's upload-bound.

**Tests:** typecheck ✅, lint ✅, unit 102/102 ✅, rls ✅, test:api 219/219 ✅ on the bulk-loaded data (audit chain verifies, hero guard PASS).

**MANUAL**
- Set `SUPABASE_DB_URL` (Supabase → Connect → Session pooler URI) in `.env.local` to get the fast reset.

## STEP 4 — Missing routes
**Status:** done

**Migration `0014_signup_outbox.sql`** (applied)
- `colleges.email_domains text[]` + `colleges.invite_code text unique`, set for SIE `{sie.demo}` / `SIE-2027` and WIT `{wit.demo}` / `WIT-2027`. The seed writes the same values.
- `students.academics_verified bool default false`.
- `outbox`: the Phase 16 schema plus `error`. Service-role only, because bodies hold sign-in links.
- `rate_limits(key, window_start, count)` + `hit_rate_limit(key, window_sec)`: an atomic upsert, service role only. This is the design the hardening phase plans, so it can reuse it.
- The seed and reset clear `outbox` before `admin_reset_demo()`, since outbox references colleges; applied migrations stay untouched.

**Helpers**
- `src/lib/mail.ts`:
  - `sendMail({to, subject, html, collegeId})` uses Resend when `RESEND_API_KEY` + `MAIL_FROM` are set, else provider `outbox` (recorded + `console.info`).
  - Every mail lands in `outbox`, with sent/failed status.
  - `linkMail()` builds an escaped one-button body.
- `src/lib/accounts.ts`:
  - `createAccount()` uses an Auth `generateLink` (signup with password, or invite) — no Supabase mail; we send the link ourselves. It then sets server-side `app_metadata {role, college_id, university_id}` and the profile row, and rolls the auth user back on any failure.
  - It refuses an email that already has a profile *before* touching Auth. Without that, `generateLink` returns the existing user and the rollback would delete someone's account; the API tests caught this.
  - Also `limit()` (fixed window, 429, fail-open with a `ponytail:` note) and `clientIp()`.
- `src/lib/officer-views.ts`: list/detail/companies read models via ctx.db (RLS). A dept_coord's counts are their department's.

**Routes** (all through withHandler/parseBody/getCollegeContext, all writes audited)
- `POST /api/auth/signup` — public:
  - Rate-limited to 10 per 10 min per IP. `.strict()`, so any extra key such as `role` is a 400.
  - The college comes from the invite code, else the email domain. Always role student.
  - Creates the profile + students row, audits `student_signup`, and mails a confirmation link. The account can't sign in until the link is opened.
  - Errors: 409 duplicate email or roll number; 400 bad code or non-college domain.
- `POST /api/admin/users/invite`:
  - college_admin → officer or dept_coord (dept required) in their own college.
  - univ_admin → college_admin in a college of their university.
  - Anything else is a 403. Invite link by mail; audits `user_invited`.
- `POST /api/officer/recruiters/invite { email, company_id, drive_ids, full_name? }` (officer/college_admin):
  - Creates a recruiter account + recruiters row + recruiter_access (approved by the officer) and mails it.
  - A recruiter already at the same company just gets the extra drives (`created:false`). Another company's drive → 400; an existing non-recruiter email → 409.
- `PATCH /api/officer/students/:id/academics-verify { verified? = true }` (officer/college_admin/dept_coord own dept; others 404). Audits `academics_verified` / `academics_unverified`.
- `GET /api/officer/drives`: drives with `counts {eligible (latest decision), applied, shortlisted, offers}`.
- `GET /api/officer/drives/:id`:
  - company, JD (without `extracted`), `rule_versions` (active flagged), counts
  - `applicants` with stage, `match {score, explanation, missing, unproven}`, `eligibility {eligible, rule_version, reasons}` and offer, best match first
- `GET /api/officer/companies`: companies + `summary {drives, completed, upcoming, last_drive_date, hires, avg_ctc_lpa, max_ctc_lpa}`.
- `GET /api/officer/students?batch&branch&q&page&page_size`: paginated (`items, page, page_size, total, pages`); q searches name/roll, sanitized.
- `GET /api/meta/features` (public) → `{ codeRunner: 'judge0'|'local-dev'|'none', mail: 'resend'|'outbox', liveJobs }`.
- Only added routes or added methods on existing paths (`GET` beside `POST /officer/drives` and `PATCH /officer/drives/:id`); nothing renamed.

**Tests:** test:api 245/245 (+26), covering:
- signup by domain and by code; no login before confirmation; role injection; bad code or domain; duplicate email or roll with no orphan account; 429
- each role's invite rules; recruiter invite, re-invite, wrong company, 403, 409
- academics-verify across roles and tenants
- drive list counts (Kavach Analyst: 90 applied / 39 shortlisted), detail shape and ordering, tenant 404
- companies; students filters, pagination, search and dept scope; features
- Test accounts are `qtest.*@sie.demo` or `@quasar-test.invalid` (never deliverable). `test:cleanup` / teardown delete them (cascading to recruiter_access), their outbox mail and the signup counters.
- typecheck ✅, lint ✅, unit 102/102 ✅, rls ✅. Hero guard PASS.
- Teardown deletes now go in 200-id chunks (a long `in(...)` list hit "request headers too large").

**Timing note:** reset:demo on this run took 62.9 s: the same 8 MB bulk load ran 55.5 s instead of 21 s because the link was degraded (a bare `psql select 1` took 1.5–3.4 s). On a normal link it's 28 s.

**MANUAL**
- To send real mail: set `RESEND_API_KEY` + `MAIL_FROM` with a verified sender domain. Until then every mail is in `public.outbox`.
- In Supabase Auth → URL configuration, add `${APP_URL}/login` to the redirect allow-list so confirmation and invite links land on the app.

## STEP 5 — docs/api.md
**Status:** done
- `docs/api.md` is generated by `npm run docs:api` (`scripts/gen-api-docs.ts`), so it stays in step with the code:
  - All **98 endpoints**, grouped by role: Public, Student, Officer / college_admin / dept_coord, Recruiter, College admin / university admin, University admin, Any signed-in user, Cron.
  - Each with method, path, auth (parsed from `getCollegeContext` / `requireRole` / `getAuthContext`, including file-level helpers), the doc comment, the **zod request schema source** and the source file.
  - **82 have a real, trimmed example request + response**, recorded from a passing test:api run (`API_EXAMPLES=.api-examples.json npm run test:api`; the file is gitignored).
- Privacy: the recorder never records the hero's (Rahul's) calls, and the generator scrubs the hero's real handles (`<hero-handle>`). A grep confirms no hero handles, repo names or personal emails in the doc.
- Hand-written sections in the generator:
  - conventions: auth, tenancy (404 not 403), envelope, status codes, error example with zod `details`
  - **approval types + payloads + what approving does** (shortlist, risk_flag, fairness_review, eligibility_override, slot_allocation)
  - a **screen map**: routes per officer / recruiter / college admin / university admin screen. Routes not built yet are marked with their phase: KPIs, heatmap, exports, NAAC = 15; invites, smart link, parse-reply, calendar = 16; recruiter search, students, drives, shortlist, access = 17. There are 15 such markers.
- Checks: typecheck ✅, lint ✅, unit 102/102 ✅, rls ✅, test:api 245/245 ✅ (the recording run).

## Overnight run 5: Phase 15 + Phase 17
- Phase 15A (KPIs + heatmap): done, 13ab4b0. Migration 0015 (`fn_kpis`, `fn_heatmap`, security invoker), `GET /api/officer/kpis`, `/api/officer/heatmap` (+ AI summary cached by data hash), `/api/officer/mock/summary`. test:api 252/252. Left: 15B exports, 15C NAAC, 17A, 17B, docs, report.
- Phase 15B (exports): done, 1a84f92. `GET /api/officer/export/{heatmap.xlsx,students.xlsx,at-risk.xlsx,mock-report.xlsx,report.pdf,naac.xlsx}`, `GET /api/university/export/rollup.xlsx`; pdfkit added (server-external). test:api now waits while another run is active on the shared demo DB (another machine was running test:api concurrently tonight). test:api 261/261. Left: 15C NAAC tests + evidence fallback, 17A, 17B, docs, report.
- Phase 15C (NAAC/NIRF): done, d1981c6. `naac.xlsx` (teammate's workbook, reused) now gives every offer an audit entry + hash (seeded offers → the college's SEED entry, labelled "seed import"); tests parse all 6 sheets, match the hash to audit_log, check the report_exported audit row and tenancy. test:api 268/268. Left: 17A, 17B, docs, report.
- Phase 17A (recruiter search): done, aa67cd8. `POST /api/officer/recruiters/:id/access`, `GET /api/recruiter/drives`, `GET /api/recruiter/search` (RLS: consent + access; drive_id → eligible only; strict query refuses gender/category filters; sort = verified count then mean confidence, with sortExplanation + matchPct), `GET /api/recruiter/students/:id` (profile_views + audit), `POST /api/recruiter/drives/:id/shortlist` (→ 'shortlist' approval by recruiter:<id>), `POST /api/recruiter/drives/:id/requirements`. unit 104/104, rls ✅, test:api 286/286. Left: 17B resume, docs, report.
- Phase 17B (resume): done, 52d52f4. `src/lib/engines/resume.ts` (buildResume + toLatex, pure), `src/lib/resume.ts` (loader + pdfkit + store on apply), `GET /api/students/me/resume.pdf|resume.tex|resume/overleaf` (?jd_id, ?include_claimed, ?include_contact); apply now stores `<uid>/resumes/<application>.pdf` in the evidence bucket and sets `applications.resume_url` (response gains `resume_url`). test:cleanup/test:api reset the tester to its seeded rows if it carries the hero's repos (left by overlapping runs). unit 107/107, rls ✅, test:api 293/293. Left: docs/api.md, final cleanup + report.
- Docs: done, 79adb02. docs/api.md regenerated: 114 endpoints, 98 with real examples (every new Phase 15/17 route has one; downloads show their recorded headers). Screen map: only Phase 16 routes still marked not built. Left: final cleanup, hero check, report-5.
- Final: test:cleanup ✅ (0 leftovers), Rahul unchanged (Orbitly ineligible 'CGPA 7.4 < 7.5 (rule v2)', no appeal), typecheck/lint ✅, unit 107/107, rls ✅, test:api 294/294. Report: docs/report-5.md. Not pushed. Nothing left in this run.

## Run 6: Phase 16 + Phase 18

- Phase 16A (invites + calendar): done, 4c85620. Migration 0016 (email_templates, outbox attachments/template/'skipped', invite response/jd/drive). Routes: officer invites list/send/parse-reply/:id/apply-reply, public invites/:token (+respond), calendar. Scheduler → slot_allocation approval; executor makes a draft drive + .ics mail. unit 110, rls ✅, test:api 309/309. Left: 16B, 16C, 18A–D, docs.
- Phase 16B (mail): done, 1e956ef. sendMail: Resend → SMTP → outbox; .ics attachments; reserved demo domains recorded as 'skipped' (never delivered); every send audited as mail_sent (no address/body in payload). GET/POST /api/officer/email-templates. unit 112, test:api 314/314. Left: 16C, 18A–D, docs.
- Phase 16C (notification mail): done, c299d22. notify({ email: { template } }) on shortlist executor, stage route (test/interview; rejections in-app only) and offer route; queueTemplated + flushOutbox in mail.ts. No response shapes changed. test:api 316/316. Left: 18A–D, docs.
- Phase 16C fix: 473952a, notify lazy-loads env/mail (unit 112/112 again).
- Phase 18A (hardening): done, b86e840. LIMITS in src/lib/accounts.ts (llm:interview-answer 30/h, quiz-generate 5/h, jd-extract 30/h, parse-reply 20/h, heatmap-summary 10/h per college, interview-generate 10/h, document-import 10/h, mock-summary 30/h; export 30/10min, search 120/h, resume 30/10min); generateJSON({ rateLimit }) counts real calls only. withHandler: UUID params → 400, Retry-After on 429. next.config headers. eslint no-restricted-imports/-syntax in .tsx. RLS +16 checks. unit 112, rls ✅, test:api 319/319. Left: 18B, 18C, 18D, docs.
- Phase 18B (crons): done, 05dbb49. requireCron accepts Authorization: Bearer or x-cron-secret; crons export GET = POST. New: cron/market, cron/outbox, cron/audit-verify. vercel.json: 5 daily crons (UTC 20:30–22:30 = IST 02:00–04:00). marketScan reads now filter by college explicitly. test:api 324/324. Left: 18C, 18D, docs.
- Phase 18C (demo freeze + demo:check): done, bda01d4. src/lib/engines/demo-freeze.ts allowlist, enforced in withHandler. scripts/demo-check.ts: 43/43 PASS. Migrations 0017/0018: verify_audit_chain set-based + inlined hash (SIE chain is 61,544 rows; /api/audit/verify was 22.6 s, now ~3.7 s end to end). Left: 18D, docs, final run.
- Phase 18D (test:all): done, 7ad6994. One && chain, so it stops at the first failure; each step labelled by npm. Full run green: unit 114, rls ✅, test:api 324/324 + hero guard, demo:check 43/43 (~12 min). Left: docs (api.md, DEMO, DEPLOY, report-6), final run.

## Run 7: demo prep

- Steps 1+2 (leftovers + demo:check WAIT): done, a5993bf. The [TEST] FAIL was a test:api run in progress (mine, recording docs examples); after it + test:cleanup: 0 leftovers, demo:check 43/43. No leaking code path; test:api now asserts a clean teardown. demo:check prints ⏳ WAIT with the last-activity age (exit 2) when a run is active. Left: demo:prep, build + secrets scan, docker-api-demo, report-7.
- Step 3 (demo:prep): done, 7324da2. Lists non-seeded accounts (now: 1 Gmail sign-up with no profile, an orphan auth user). Dry run by default; --delete + --confirm deletes and audits demo_prep_user_deleted. Refusal / skip / dry-run paths checked; nothing deleted. Left: build + secrets scan, docker-api-demo, report-7.
- Step 4 (build + scan): done, ae21b23. npm run build exit 0; before the fix withHandler logged ~30 '[api] unhandled error' prerender bail-outs (routes still ended up dynamic), now 0. Only /api/meta/features is static (env only). .env.example ⊇ DEPLOY.md vars. Scan of tracked files: no keys/tokens/private keys, no phone numbers, no real emails (2 Supabase template comments, 1 fictional test address). Hero's own public handles remain by design in data/fixtures/{github,leetcode,codeforces} and 3 planning docs (listed in report-7). Left: docker-api-demo (done outside the repo), report-7.
- Step 5 (docker-api-demo): done, 8d76154 (DEMO.md link). ../docker-api-demo: Express API (GET /health, GET/POST /items), node:test 4/4, README with exact live-push steps; 3 commits made now (49eb7f2, 531008e, 03d4959) on main, no remote, nothing pushed; Dockerfile + .dockerignore only in the git-ignored LIVE_PUSH_DOCKERFILE.txt (split commands verified). Left: final cleanup/check, report-7.
- Step 6 (final): done, 293b03f. test:cleanup clean; Rahul unchanged (Orbitly ineligible, 0 appeals, SQL+Python verified, Docker claimed); demo:check 43/43 after making verify_audit_chain SECURITY DEFINER (0019/0020, /api/audit/verify ~2 s); test:rls ALL PASS; docs/report-7.md written.
