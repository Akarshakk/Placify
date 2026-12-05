# Placify — Backend Build Prompts (everything except frontend)

How to use this file:
- Run prompts **in order**, one phase at a time, in Claude Code.
- Before Phase 0, copy `info&research.md` and `plan.md` into the repo's `/docs` folder — every prompt tells the agent to read them.
- After each phase: do the **Manual steps**, check the **Done when** list, then share the output/errors before moving to the next phase.

## Project notes (actual stack, from build outputs — later prompts follow these)
- **Coding agent: Claude Code (Opus 5.5, medium effort).** Use high effort for Phases 1, 6, 8, 10, 12 (schema/RLS, verification, eligibility, mock drive, risk model). Start a fresh session per phase; `CLAUDE.md` in the repo root gives each session the context.
- **Next.js 16.5** (not 14): route handlers are dynamic by default, no `export const dynamic`; `cookies()`/`headers()` are async; `typecheck` = `next typegen && tsc --noEmit`.
- **Gemini model**: `gemini-2.5-flash` is retired for new users → use `GEMINI_MODEL=gemini-3.5-flash-lite` (default in env.ts too).
- **Gemini free tier = ~15 requests/min.** `llm.ts` now retries 429/503 (≤3×, server-suggested wait, cap 60s). Never call the LLM in loops over many rows (seeds, batch jobs) — use deterministic code or cache; keep LLM calls to per-user actions.
- **zod 4**: use built-in `z.toJSONSchema` → Gemini `responseJsonSchema`.
- **xlsx**: SheetJS 0.20.3 from the SheetJS CDN (not npm's version).
- Required env: 3 Supabase keys, `GEMINI_API_KEY`, `GITHUB_TOKEN`. Everything else is optional or has a default.
- Docs live in `/docs` (info&research.md, plan.md, except_frontend.md).

## Phase roadmap
| Phase | What it builds | Status |
|---|---|---|
| 0 | Project setup, folder structure, shared libs (Supabase, LLM, API helpers) | ✅ done |
| 0.1 | Integration-flag fix, extra env vars, `smoke:llm` (`generateJSONWithMeta` added) | ✅ done (run smoke test yourself) |
| 1 | Database schema, RLS tenant isolation, hash-chained audit log, leak tests | ✅ done (28/28 RLS tests pass) |
| 2 | Static data: skill taxonomy, roles, curated resources, question banks | ✅ done (169 skills, 150/12/120 Qs) |
| 2.1 | Hide answers / hidden tests / reference solutions from students | ✅ done |
| 3 | Seed script: 2 colleges, 300 students, 900 past students, companies, drives, demo logins | ✅ done (~19s, re-runnable) |
| 4 | Auth, roles, identity linking (GitHub/LinkedIn), consent & onboarding APIs, dev test page | ✅ done (43/43 test:api; LinkedIn skipped) |
| 5 | Evidence ingestion connectors (GitHub, LeetCode, Codeforces, Credly, Coursera, LinkedIn, resume, uploads) + ownership codes | prompt ready |
| 6 | Verification engine (Claimed/Verified/Expired with explanations) | prompt ready |
| 7 | JD extraction, gap analysis, target companies, explainable matching | prompt ready |
| 8 | Eligibility engine (versioned rules, reasons, appeals) | prompt ready |
| 9 | Drives, applications, offers, approval executors | prompt ready |
| 10 | Mock Drive (aptitude, Judge0 machine test, AI interview, report) + quizzes | prompt ready |
| 11 | Learning path generator + proof tasks | prompt ready |
| 12 | Predictive placement agent (logistic regression) | prompt ready |
| 13 | Industry skill-gap agent + workshops | prompt ready |
| 14 | Fairness check (four-fifths) | prompt ready |
| 15 | KPIs, heatmap, Excel/PDF, NAAC/NIRF export | prompt ready |
| 16 | Communications: bulk invites, smart link, slot allocation, calendar | prompt ready |
| 17 | Recruiter search + resume (PDF + Overleaf) | prompt ready |
| 18 | Hardening, crons, API docs, demo checks | prompt ready |
| ★ | **OVERNIGHT RUN** — one prompt that builds 5 → 18 unattended | see bottom of file |

---

## Phase 0 — Project setup & shared libraries

**What it's for:** Creates the Next.js + TypeScript project that will hold all backend API routes (frontend gets added later in the same repo), installs every library we need, and builds the shared helpers every later phase uses: Supabase clients, a Gemini wrapper that returns validated JSON and caches responses (so the demo never waits on the LLM twice), and standard API helpers for auth, validation and errors.

### Prompt
```
You are building the backend of "Placify", an Agentic Placement Intelligence Platform for college Training & Placement cells. Read /docs/info&research.md and /docs/plan.md fully before writing code — they are the source of truth. We are building BACKEND ONLY right now (API routes, DB, scripts, agents). Do not build any UI pages beyond what Next.js generates by default.

TASK: Set up the project foundation.

1. Project
- Next.js 14+ (App Router) with TypeScript (strict mode), ESLint, src/ directory, import alias "@/*".
- Package manager: npm.
- Folder structure (create all, with a short README.md in each explaining its purpose):
  src/app/api/            -> all REST API route handlers (Next.js route.ts files)
  src/lib/                -> shared server code
  src/lib/supabase/       -> Supabase clients
  src/lib/engines/        -> pure business logic (verification, eligibility, matching, fairness, risk) — no HTTP code here
  src/lib/agents/         -> AI agents (profiler, gap-scan, risk, scheduler, interview)
  src/lib/connectors/     -> external data connectors (github, leetcode, codeforces, credly, coursera, linkedin, resume)
  src/types/              -> shared TypeScript types
  supabase/migrations/    -> SQL migrations
  supabase/tests/         -> SQL test scripts
  scripts/                -> seed, reset, validation scripts (run with tsx)
  data/                   -> static JSON (taxonomy, roles, resources, question banks)
  ml/                     -> Python notebook/scripts for the risk model
  docs/                   -> already contains info&research.md and plan.md

2. Install dependencies
- Runtime: @supabase/supabase-js, @supabase/ssr, zod, @google/genai, pdf-parse, xlsx, jszip, papaparse, resend, date-fns, nanoid
- Dev: tsx, @types/node, @types/papaparse, @faker-js/faker, dotenv, supabase (CLI as dev dependency)
- Add npm scripts: "db:push" (supabase db push), "db:reset" (supabase db reset), "seed" (tsx scripts/seed.ts), "typecheck" (tsc --noEmit)

3. Environment
- Create .env.example (and add .env.local to .gitignore) with:
  NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY,
  GEMINI_API_KEY, GEMINI_MODEL (default "gemini-2.5-flash"),
  GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, GITHUB_TOKEN (server token for public API calls),
  JUDGE0_URL, JUDGE0_KEY, RESEND_API_KEY, MAIL_FROM, APP_URL, ADZUNA_APP_ID, ADZUNA_APP_KEY,
  HERO_GITHUB_USERNAME, HERO_LEETCODE_USERNAME, HERO_CODEFORCES_HANDLE
- src/lib/env.ts: validate env with zod at import time; throw a clear error listing missing vars. Make Judge0, Resend, Adzuna, GitHub OAuth vars optional (features degrade gracefully when missing).

4. Supabase clients (src/lib/supabase/)
- server.ts: createUserClient() using @supabase/ssr with Next.js cookies (respects RLS, acts as the logged-in user).
- admin.ts: createAdminClient() using SUPABASE_SERVICE_ROLE_KEY (bypasses RLS) — server-only; add a runtime guard that throws if imported in a browser context.

5. LLM wrapper (src/lib/llm.ts)
- Function: generateJSON<T>({ system, prompt, schema: ZodSchema<T>, cacheKey?: string, temperature?: number }): Promise<T>
- Uses @google/genai with GEMINI_MODEL, responseMimeType "application/json", and passes a JSON schema derived from the zod schema (write a small zodToGeminiSchema helper, or use zod-to-json-schema if simpler — add the dependency).
- Validates the response with zod; on validation failure retry up to 2 times, adding the validation error to the prompt.
- Caching: before calling, compute sha256 of (model + system + prompt) or use cacheKey; look up table llm_cache (key text pk, response jsonb, created_at) via admin client; return cached if present; otherwise call and store. (The table is created in Phase 1 — make the cache fail-soft: if the table doesn't exist, just skip caching and log a warning.)
- Also export generateText({system, prompt}) for plain text.
- Log every call (model, latency, cache hit/miss) with console.info.

6. API helpers (src/lib/api.ts)
- ok(data, status=200), fail(message, status, details?) returning NextResponse JSON in shape { ok: boolean, data?: any, error?: { message, details } }.
- withHandler(handler) wrapper: catches errors, maps ZodError -> 400, custom AppError(status) -> status, everything else -> 500 with a safe message.
- parseBody(req, zodSchema) helper.
- getAuthContext(): reads the Supabase session via createUserClient and returns { userId, role, collegeId, universityId } from the user's app_metadata; throws AppError(401) if not logged in.
- requireRole(ctx, ...roles): throws AppError(403) if role not allowed.
  Roles enum (src/types/roles.ts): 'univ_admin' | 'college_admin' | 'dept_coord' | 'officer' | 'student' | 'recruiter'.

7. Health route
- GET /api/health -> { ok: true, data: { time, env: which optional integrations are configured (booleans), db: true/false after a trivial query } }.

8. Quality
- Everything must pass `npm run typecheck` and `npm run lint`.
- Write a root README.md: what Placify is (2 lines), folder map, how to set env, how to run.

Output: list every file created, and the exact commands I must run.
```

### Manual steps
1. Create a GitHub repo and open it in Antigravity. Put `info&research.md` and `plan.md` in `/docs` **before** running the prompt.
2. Create a **Supabase** project (region: **Mumbai / ap-south-1**). From Project Settings → API copy URL, anon key, service_role key into `.env.local`.
3. Get a **Gemini API key** from Google AI Studio → `.env.local`.
4. Create a GitHub **personal access token** (classic, no scopes needed for public data) → `GITHUB_TOKEN`.
5. Install Supabase CLI login: `npx supabase login` then `npx supabase link --project-ref <your-ref>`.
6. Run `npm run dev` and open `http://localhost:3000/api/health`.

### Done when
- `/api/health` returns `ok: true` (db may be false until Phase 1 — fine).
- `npm run typecheck` passes.

### Phase 0.1 — Fix-up + live smoke test (run after real `.env.local` is filled)
**What it's for:** Fixes the health route reporting Judge0 as configured when it isn't, lets env validation accept the DB URL that Phase 1 needs, and adds a script that makes one real Gemini call so you know the LLM wrapper works before anything depends on it.
```
Small fixes to the Phase 0 setup:
1. /api/health currently reports judge0: true even when JUDGE0_URL/JUDGE0_KEY are placeholders or defaults. Report an integration as configured only if all of its env vars are set, non-empty, and not equal to the placeholder values in .env.example.
2. Add SUPABASE_DB_URL (optional) and DEMO_PASSWORD (optional, default "Quasar@2026") to src/lib/env.ts and .env.example.
3. Add scripts/smoke-llm.ts (npm script "smoke:llm"). It calls generateJSON with a zod schema { skills: string[], category: string } and the prompt "Extract technical skills from: 'Built a REST API in FastAPI with PostgreSQL, containerised with Docker'". Print the result, latency and whether the cache was hit. Run it twice: the second run should print a cache warning (the llm_cache table doesn't exist until Phase 1) and still succeed.
Keep typecheck and lint passing.
```
**Manual:** fill `.env.local` with real values → `npm run smoke:llm` → you should see skills like FastAPI, PostgreSQL, Docker, REST.

---

## Phase 1 — Database schema, tenant isolation (RLS), audit log

**What it's for:** Builds the whole database in one migration: every table from plan.md §5, row-level security so each college only ever sees its own data (the PS's multi-tenant requirement), role-based access (student sees own data, officer sees college, recruiter sees only approved + consented students), a hash-chained append-only audit log that proves nothing was tampered with, and an automated cross-tenant leak test (explicitly asked for in the PS).

### Prompt
```
Read /docs/plan.md sections 5 (data model) and 6.9–6.10 (audit log, multi-tenancy) before starting. Project foundation already exists (Phase 0).

TASK: Create the complete Postgres schema for Supabase as migrations in supabase/migrations/, plus tests.

A. Migration 0001_core.sql — extensions & enums
- Enable pgcrypto.
- Enums: user_role ('univ_admin','college_admin','dept_coord','officer','student','recruiter'); skill_state ('claimed','verified','expired'); skill_category ('frontend','backend','dsa','cloud_devops','data_ml','core_cs','soft'); source_type ('github','leetcode','codeforces','credly','coursera','linkedin','resume','manual'); evidence_type ('repo','commit','leetcode','codeforces','badge','cert','mock','quiz','mentor','upload','linkedin','resume'); app_stage ('applied','shortlisted','test','interview','offer','rejected','withdrawn'); approval_status ('pending','approved','rejected','overridden'); outcome_type ('placed','higher_studies','entrepreneur','unplaced','competitive_exam').

B. Migration 0002_tables.sql — tables (uuid pk default gen_random_uuid(), created_at timestamptz default now() on all)
Tenant tables carry college_id uuid not null references colleges(id). Global tables: universities, skills.
- universities(id, name)
- colleges(id, university_id fk, name, code unique, tier int)
- profiles(id = auth.users.id pk, role user_role, college_id null for recruiter/univ_admin, university_id, dept text, full_name, email)
- recruiters(id = profiles.id, company_id fk)
- students(id = profiles.id pk, college_id, roll_no, full_name, dob date, branch text, batch int, cgpa numeric(4,2), active_backlogs int, past_backlogs int, pct_10 numeric, pct_12 numeric, gender text null, category text null, fairness_consent bool default false, target_role text, outcome outcome_type null, ctc_lpa numeric null, mentor_id uuid null, is_minor bool generated from dob)
- skills(id, slug unique, name, category skill_category, aliases text[])
- sources(id, college_id, student_id fk, type source_type, handle text, consent_on bool, owner_verified bool default false, ownership_code text, last_synced timestamptz, consent_granted_at, revoked_at, unique(student_id,type))
- evidence(id, college_id, student_id, source_id null, type evidence_type, title, url, meta jsonb, observed_at timestamptz)
- student_skills(id, college_id, student_id, skill_id, state skill_state, confidence numeric(3,2), evidence_ids uuid[], origin text, verified_at, expires_at, updated_at, unique(student_id, skill_id))
- skill_state_history(id, college_id, student_id, skill_id, from_state, to_state, reason text, evidence_id null)
- questions(id, college_id null = global bank, type text check in ('aptitude','coding','interview'), role text null, topic, difficulty int, content jsonb, approved bool default true)
- mock_attempts(id, college_id, student_id, role, aptitude_score int, aptitude_max int, coding_score int, coding_max int, interview_score int, interview_max int, weak_topics text[], report jsonb, status text, started_at, completed_at)
- learning_paths(id, college_id, student_id, role, graph jsonb, status)
- path_tasks(id, college_id, path_id, skill_id, kind text check in ('study','practice','project','retest','quiz'), title, resource_url, status text default 'todo', evidence_id null, order_index int)
- companies(id, college_id, name, sector, contact_name, contact_email, history jsonb)
- invites(id, college_id, company_id, token text unique, status text default 'draft' check in ('draft','sent','clicked','accepted','declined'), proposed_slots jsonb, picked_slot timestamptz, sent_at, clicked_at, responded_at)
- jds(id, college_id, company_id, role, text, extracted jsonb, ctc_lpa numeric)
- drives(id, college_id, company_id, jd_id, title, drive_date timestamptz, rounds jsonb, status text, active_rule_id null)
- eligibility_rules(id, college_id, drive_id, version int, rule jsonb, created_by, unique(drive_id, version))  -- immutable: block UPDATE with a trigger
- eligibility_decisions(id, college_id, student_id, drive_id, rule_id, rule_version, inputs jsonb, eligible bool, failed_clauses jsonb)
- appeals(id, college_id, decision_id, student_id, reason, status approval_status default 'pending', resolved_by, comment, resolved_at)
- applications(id, college_id, student_id, drive_id, stage app_stage, resume_url, updated_at, unique(student_id, drive_id))
- offers(id, college_id, application_id, ctc_lpa numeric, accepted bool)
- risk_scores(id, college_id, student_id, prob_placed numeric, band text, reasons jsonb, model_version text, approval_id null, notified_at null)
- market_trends(id, skill_id, month date, demand_pct numeric, source text)  -- global, no college_id
- workshops(id, college_id, skill_id, title, date, before_pct numeric, after_pct numeric null)
- approvals(id, college_id, type text, payload jsonb, proposed_by text (agent name), status approval_status default 'pending', decided_by, decided_at, note)
- notifications(id, college_id, user_id, title, body, link, read bool default false)
- recruiter_access(id, college_id, recruiter_id, drive_id, approved_by, approved_at)
- share_consents(id, college_id, student_id, company_id, granted bool, updated_at, unique(student_id, company_id))
- profile_views(id, college_id, recruiter_id, student_id, viewed_at)
- audit_log(id bigserial pk, college_id uuid null, actor_id uuid null, actor_type text check in ('user','agent','system'), action text, entity text, entity_id text, payload jsonb, prev_hash text, hash text, created_at)
- llm_cache(key text pk, response jsonb, created_at)
Add indexes on every college_id, student_id, drive_id, and (student_id, skill_id).

C. Migration 0003_audit.sql — tamper-evident audit log
- BEFORE INSERT trigger on audit_log: take pg_advisory_xact_lock on hashtext(coalesce(college_id::text,'global')); prev_hash = hash of the latest row for the same college_id (or 'GENESIS'); hash = encode(digest(prev_hash || canonical text of (college_id, actor_id, actor_type, action, entity, entity_id, payload::text, created_at), 'sha256'), 'hex').
- Block UPDATE and DELETE on audit_log with a trigger that raises an exception (even for service role).
- Function verify_audit_chain(p_college uuid) returns table(ok bool, total bigint, first_broken_id bigint) — recomputes the chain in order.
- Function log_audit(p_college uuid, p_actor uuid, p_actor_type text, p_action text, p_entity text, p_entity_id text, p_payload jsonb) — SECURITY DEFINER, inserts a row.
- Generic AFTER INSERT/UPDATE/DELETE trigger function audit_row_change() attached to: student_skills, eligibility_rules, eligibility_decisions, appeals, applications, offers, approvals, sources, share_consents, risk_scores. It calls log_audit with action = TG_OP and payload = {old, new} (omit large fields like evidence meta). actor_id = auth.uid() if present.

D. Migration 0004_rls.sql — row-level security
- Helper functions (SQL, STABLE, SECURITY DEFINER, search_path set): auth_role() returns user_role from auth.jwt()->'app_metadata'->>'role'; auth_college() returns uuid from app_metadata college_id; auth_university() similarly.
- Enable RLS on every table.
- Policies:
  * students/sources/evidence/student_skills/skill_state_history/mock_attempts/learning_paths/path_tasks/applications/appeals/share_consents/notifications: student can SELECT own rows (student_id = auth.uid() or user_id = auth.uid()); student can INSERT/UPDATE own sources, share_consents, appeals, applications (stage 'applied'/'withdrawn' only), notifications.read.
  * officer, college_admin, dept_coord: full SELECT on rows where college_id = auth_college(); INSERT/UPDATE on workflow tables (drives, jds, companies, invites, eligibility_rules, eligibility_decisions, approvals, applications, offers, workshops, questions where college_id = auth_college(), recruiter_access, appeals resolution). dept_coord additionally restricted to students whose branch = their profiles.dept (implement via a helper).
  * recruiter: SELECT students + student_skills + evidence ONLY where exists recruiter_access(recruiter_id = auth.uid(), drive for that college) AND share_consents.granted = true for (student, recruiter's company). Also SELECT drives they have access to; INSERT profile_views.
  * univ_admin: no row access to student tables; give SELECT on a view v_university_rollup (college_id, college name, students count, placed count, verified coverage) filtered by colleges.university_id = auth_university().
  * questions with college_id null: SELECT for all authenticated users; skills, market_trends: SELECT for all authenticated.
  * audit_log: SELECT for officer/college_admin of that college only; no INSERT except via log_audit.
  * llm_cache: no access for anon/authenticated (service role only).
- The service role bypasses RLS (default) — that's what server agents use.

E. supabase/tests/tenant_isolation.sql (and an npm script "test:rls" that runs it with psql against the linked DB using the DB connection string from env SUPABASE_DB_URL)
- Create 2 colleges, 1 student + 1 officer in each (insert directly into auth.users with fake ids if needed, or simulate by `set local role authenticated; set local request.jwt.claims = '{...}'`).
- Assert: college A officer sees 0 rows of college B in students, student_skills, applications, audit_log; student A cannot see student A2's skills; recruiter without access sees 0 students; recruiter with access but without share consent sees 0; with both sees exactly 1; univ_admin sees 0 student rows but sees rollup.
- Assert audit: insert 3 audit rows, verify_audit_chain ok = true; attempt UPDATE -> raises; (document that tampering demo requires temporarily disabling the trigger as superuser).
- Print PASS/FAIL per assertion; wrap in a transaction and ROLLBACK at the end.

F. Also generate src/types/database.ts using `supabase gen types typescript --linked` (give me the command; add npm script "db:types").

G. We do NOT run a local Supabase/Docker stack — everything targets the linked remote project. Change the npm scripts: "db:push" -> "supabase db push --linked" (or --remote, whichever this CLI version accepts; check `npx supabase db push --help`), "db:types" -> "supabase gen types typescript --linked > src/types/database.ts", "db:reset" -> remove it (it wipes the remote DB; reset:demo in Phase 3 replaces it).

Output: the migration files, the test file, and exact commands to apply and test.
```

### Manual steps
0. Make sure `npx supabase init` and `npx supabase link --project-ref <ref>` were run (Phase 0 commands).
1. `npm run db:push` to apply migrations to your Supabase project.
2. In Supabase → Project Settings → Database, copy the **connection string (URI)** → `SUPABASE_DB_URL` in `.env.local`. Install `psql` if missing (`brew install libpq` / `sudo apt install postgresql-client`).
3. Run `npm run test:rls` — every line should say PASS.
4. Run `npm run db:types`.

### Done when
- All migrations applied without error; Supabase Table Editor shows all tables.
- `test:rls` all PASS; audit chain verify returns ok.

---

## Phase 2 — Static data: taxonomy, roles, resources, question banks

**What it's for:** Creates the fixed reference data everything else depends on: a ~150-skill taxonomy with aliases (so "React.js" and "ReactJS" count as the same skill — needed for verification, gap and market analysis), target-role definitions with skill weights, a curated (non-hallucinated) learning-resource library, and the Mock Drive question banks (aptitude, coding problems with test cases, interview questions with rubrics). Includes validation scripts so wrong answers and dead links are caught before the demo.

### Prompt
```
Read /docs/plan.md sections 6.1, 6.3, 6.4, 6.5 first. Phases 0–1 are done.

TASK: Create static data files in /data, validation scripts, and a loader.

1. data/skills.json — ~150 skills. Each: { slug, name, category (frontend|backend|dsa|cloud_devops|data_ml|core_cs|soft), aliases: string[], detect: { languages?: string[] (GitHub linguist names), packages?: string[] (npm/pypi/maven names that imply the skill), files?: string[] (e.g. "Dockerfile", ".github/workflows"), leetcodeTags?: string[] } }.
   Must include at least: HTML, CSS, JavaScript, TypeScript, React, Next.js, Vue, Angular, Tailwind, Node.js, Express, Django, Flask, FastAPI, Spring Boot, Java, Python, C, C++, Go, Rust, Kotlin, SQL, PostgreSQL, MySQL, MongoDB, Redis, REST APIs, GraphQL, Git, Linux, Docker, Kubernetes, AWS, Azure, GCP, CI/CD, Terraform, Pandas, NumPy, scikit-learn, TensorFlow, PyTorch, Machine Learning, Deep Learning, NLP, Computer Vision, Statistics, Power BI, Tableau, Excel, Arrays, Strings, Linked Lists, Trees, Graphs, Dynamic Programming, Greedy, Recursion, Sorting & Searching, Hashing, OOP, DBMS, Operating Systems, Computer Networks, System Design, Data Structures, Algorithms, Communication, Aptitude-Quant, Aptitude-Logical, Aptitude-Verbal — and fill the rest with commonly demanded Indian campus-hiring skills.
   Slugs: lowercase kebab-case. Aliases must be lowercase and unique across the whole file.

2. data/roles.json — 8 target roles: sde, backend, frontend, fullstack, data-analyst, data-scientist-ml, devops-cloud, qa-automation. Each: { slug, name, description, skills: [{ slug, weight (0.1–1.0), required: bool }], codingProblemTags: string[], interviewTopics: string[], aptitudeWeight }.

3. data/resources.json — for EVERY skill slug, 1–3 resources: { skillSlug, title, url, type: 'docs'|'course'|'practice'|'roadmap', free: true }.
   IMPORTANT: do not invent deep URLs. Only use stable top-level or well-known pages from these domains: roadmap.sh, developer.mozilla.org, docs.python.org, react.dev, nextjs.org/docs, nodejs.org/en/learn, expressjs.com, fastapi.tiangolo.com, docs.djangoproject.com, spring.io/guides, www.postgresql.org/docs, dev.mysql.com/doc, www.mongodb.com/docs, docs.docker.com, kubernetes.io/docs, aws.amazon.com/getting-started, learn.microsoft.com, cloud.google.com/docs, scikit-learn.org, pandas.pydata.org/docs, pytorch.org/tutorials, www.tensorflow.org/tutorials, leetcode.com/explore, www.geeksforgeeks.org, www.freecodecamp.org/learn, www.kaggle.com/learn, sqlbolt.com, www.hackerrank.com/domains, git-scm.com/doc, cp-algorithms.com, www.indiabix.com.
   Prefer roadmap.sh/<topic> pages and official docs landing pages.

4. data/questions/aptitude.json — 150 questions: 50 quant, 50 logical, 50 verbal. Each: { id, topic (quant|logical|verbal), subtopic (e.g. percentages, time-work, syllogisms, blood-relations, reading-comprehension, sentence-correction), difficulty 1–3, question, options: [4 strings], answerIndex, explanation }. Indian campus-placement style (TCS NQT / Infosys / AMCAT level). Every quant question must be solvable and the explanation must show the working.

5. data/questions/coding.json — 12 problems, tagged so every role has at least 2: { id, title, statement, inputFormat, outputFormat, constraints, tags[], difficulty, roles[], marks: 10, sampleTests: [{stdin, stdout}] (2), hiddenTests: [{stdin, stdout}] (8, including edge cases), referenceSolution: { language: "python3", code } }. Problems must use stdin/stdout only. Include at least 2 SQL-flavoured problems implemented as plain stdin/stdout logic (e.g. group-by/aggregation simulation) for backend/data roles.

6. data/questions/interview.json — for each role, 15 questions: { id, role, topic, question, idealPoints: string[] (4–6 bullet points a good answer covers), rubric: { 0: "...", 1: "...", 2: "...", 3: "..." } }. Topics must map to skill slugs where possible (e.g. "sql", "rest-apis", "oop", "dbms").

7. Validation scripts (scripts/), each runnable with tsx and wired as npm scripts:
   - validate:data — checks: unique slugs/aliases, every roles.json/resources.json/interview topic slug exists in skills.json, every skill has ≥1 resource, aptitude answerIndex in range, 50/50/50 split. Exit 1 on any error with a clear list.
   - check:links — HEAD (fallback GET) every resources.json URL with 8s timeout, concurrency 10; print broken ones; write data/broken-links.json. Do not fail the build, just report.
   - validate:coding — for each coding problem, run referenceSolution locally with python3 (child_process, 5s timeout) against all sample + hidden tests; report any mismatch. Fix any problem whose reference solution fails before finishing.
   - validate:aptitude — re-ask Gemini (via src/lib/llm.ts generateJSON) to independently solve each quant question and compare with answerIndex; output data/aptitude-disagreements.json listing mismatches for human review (do not auto-change answers).

8. scripts/load-static.ts (npm "load:static") — upserts skills into the skills table (by slug) and aptitude/coding/interview questions into questions with college_id = null (global bank), approved = true. Idempotent.

Output: all files, summary counts (skills, resources, questions by type), and results of validate:data and validate:coding.
```

### Manual steps
1. Run `npm run validate:data` and `npm run validate:coding` — must pass.
2. Run `npm run check:links` → open `data/broken-links.json`, replace or delete broken entries (or ask the agent to fix them).
3. Run `npm run validate:aptitude` → open `data/aptitude-disagreements.json` and **personally check** the flagged questions (fix wrong answers by hand — this is the one thing an AI can't be trusted on).
4. Run `npm run load:static` and confirm rows in `skills` and `questions` tables.

### Done when
- ~150 skills, 8 roles, every skill has ≥1 working link, 150 aptitude / 12 coding / 120 interview questions loaded.

---

## Phase 2.1 — Protect question answers

**What it's for:** Right now any logged-in student can read correct answers, hidden coding tests and reference solutions straight from the API, so the Mock Drive would be trivially cheatable. This splits every question into a public part (what students see) and a secret part (answers, hidden tests, rubrics) that only the server and officers can read.

### Prompt
```
Security fix: students can currently read answers, hidden tests and reference solutions for the global question bank via the API.

Create migration 0005_question_secrets.sql (renumber Phase 3's reset migration to 0006 if needed):
1. New table question_secrets(question_id uuid pk references questions(id) on delete cascade, college_id uuid null, answer jsonb) holding: aptitude -> { answerIndex, explanation }; coding -> { hiddenTests, referenceSolution }; interview -> { idealPoints, rubric }.
2. Migrate existing data: move those fields out of questions.content into question_secrets.answer, leaving only student-safe fields in questions.content (aptitude: question, options; coding: title, statement, formats, constraints, sampleTests; interview: question, topic).
3. RLS on question_secrets: no access for student or recruiter; SELECT for officer/college_admin (global rows + own college); write only via service role. Service role (server code) reads it for grading.
4. Update scripts/load-static.ts to write the split (content -> questions, secrets -> question_secrets) idempotently.
5. Add assertions to supabase/tests/tenant_isolation.sql: student sees questions but 0 rows in question_secrets and no 'answerIndex'/'hiddenTests'/'referenceSolution'/'rubric' keys anywhere in questions.content; officer sees question_secrets.
6. Add a TS helper src/lib/engines/questions.ts: getQuestionsForStudent(ids) (safe fields only, via user client) and getQuestionSecrets(ids) (admin client, server-only) for grading in Phase 10.
Run db:push, load:static, test:rls, db:types. Keep typecheck and lint passing.
```

### Manual steps
1. `npm run db:push` (answer Yes) → `npm run load:static` → `npm run test:rls` (expect ALL PASS incl. new question checks) → `npm run db:types`.
2. Commit.

### Done when
- test:rls ALL PASS with the new assertions; Supabase Table Editor shows `question_secrets` with 282 rows.

---

## Phase 3 — Seed data (synthetic college + demo logins)

**What it's for:** Every dashboard, the risk model, the fairness check and the NAAC export need data that doesn't exist yet. This builds a deterministic seed script that creates a realistic demo college (plus a second college to prove data isolation), 300 current students with skills/evidence/mock attempts, 900 past students with placement outcomes (training data for the risk model and history for NAAC/NIRF), 30 companies, drives in every stage, a deliberately biased drive for the fairness demo, and ready-to-use demo logins. Also a reset script so you can restore a clean demo state in one command.

### Prompt
```
Read /docs/plan.md section 7 (seed data) and 10 (demo script). Phases 0–2 are done; skills and questions are loaded.

TASK: Build scripts/seed.ts (npm "seed") and scripts/reset-demo.ts (npm "reset:demo"). Use the Supabase admin client (service role). Use @faker-js/faker with locale en_IN and a FIXED seed (faker.seed(2026)) so runs are reproducible. Batch inserts (500 rows per call). Log progress per step. All names of institutions/companies are fictional demo data.

0. Do NOT call the LLM anywhere in the seed (Gemini free tier is ~15 req/min). All text (JD text, evidence titles, reports) must be generated deterministically from templates + faker.

1. Clean step: delete all seeded rows (in FK-safe order) except skills/questions/question_secrets/market_trends global data. Note: audit_log cannot be deleted by design — instead, seed into fresh colleges each run is NOT acceptable; so: implement reset by truncating audit_log as superuser via a SQL function admin_reset_demo() (SECURITY DEFINER, owner postgres) that temporarily disables the audit triggers, truncates tenant tables + audit_log, re-enables triggers. Create it as the next migration number after the existing ones (e.g. 0006_reset.sql). It must be callable only by service role. Also disable audit triggers during the bulk seed itself (re-enable at the end, then write ONE summary audit row per college "demo data seeded") so the seed stays fast on the free-tier DB.

2. Tenancy
- University: "Mumbai Technical University (Demo)".
- College A: "Sanghvi Institute of Engineering (Demo)", code SIE, tier 1 — the main demo college.
- College B: "Western Institute of Technology (Demo)", code WIT, tier 2 — 40 students only, for the isolation demo.

3. Demo users (create in Supabase Auth with admin.createUser, email_confirm true, password from env DEMO_PASSWORD default "Quasar@2026"; set app_metadata { role, college_id, university_id } and insert matching profiles rows):
- officer@sie.demo (officer, College A), coord.cse@sie.demo (dept_coord, dept CSE), admin@sie.demo (college_admin)
- officer@wit.demo (officer, College B)
- univ@mtu.demo (univ_admin)
- recruiter@nimbus.demo (recruiter, company "Nimbus Systems")
- rahul@sie.demo (student, College A) — the HERO student (see 7)
- 5 more student logins: student1..5@sie.demo
- Other students get auth users too (email <rollno>@sie.demo) so every student row has a profiles row.

4. Current students (College A): 300 total. Branches CSE 90, IT 70, DS 60, EXTC 50, MECH 30. Batch 2027 (final year) 180, batch 2028 120. Gender ~62% M / 38% F; category GEN 45%, OBC 27%, SC 12%, ST 6%, EWS 10%; fairness_consent true for 85% (null gender/category for the rest). Generate a hidden latent "ability" ~ N(0,1) per student and derive correlated features: cgpa (5.5–9.8), backlogs (more likely at low ability), pct_10/pct_12, target_role (weighted by branch).
- Sources: 80% have GitHub, 60% LeetCode, 25% Codeforces, 30% Credly, 40% Coursera, 50% LinkedIn (consent_on true, owner_verified true for 80% of those).
- Evidence + student_skills: based on ability and branch, give each student 6–18 skills from skills.json with states: verified (evidence rows of matching type with realistic titles/urls like https://github.com/<handle>/<repo>, observed_at within last 18 months; confidence 0.6–0.95), claimed (origin resume/linkedin, no evidence), expired (evidence older than 12 months). Set expires_at = observed_at + 12 months. Make SQL weak across the batch (~60% of CSE/IT not verified in SQL) and Docker rare (~10% verified) — these drive the demo storyline.
- mock_attempts: 70% of batch-2027 students have 1–3 attempts with scores correlated with ability, weak_topics populated, report jsonb with per-round breakdown.
- learning_paths + path_tasks for those with attempts; completion 0–100% correlated with ability.

5. Past students (College A, history for ML + accreditation): batches 2024, 2025, 2026 — 300 each (900). Same feature generation + an outcome generated by a logistic function of (cgpa, backlogs, verified coverage, mock avg, path completion) plus noise, targeting overall placement ~72%, 2024 ~65%, 2025 ~70%, 2026 ~74%. For placed: ctc_lpa lognormal median ~6.5 LPA (range 3.5–28). ~10% higher_studies, ~3% competitive_exam (GATE/NET), ~2% entrepreneur. Store a CSV export at ml/training_data.csv with columns: student_id, batch, branch, cgpa, active_backlogs, verified_coverage, mock_avg, mock_trend, path_completion, days_since_evidence, shortlist_rate, placed (0/1). Do NOT include gender/category in the CSV.

6. Companies, JDs, drives (College A)
- 30 fictional companies (e.g. "Nimbus Systems", "Kavach Fintech", "Orbitly Labs"...) across sectors IT services, product, fintech, analytics, core engineering; contact names/emails at <company>.demo; history jsonb with past years' hires and CTC.
- 8 upcoming drives (next 2–10 weeks), each with a realistic JD text (role, responsibilities, required skills from taxonomy, CTC), rounds jsonb, and an eligibility rule (version 1; at least one drive with a v2 rule) e.g. cgpa >= 7, active_backlogs == 0, branch in [...], plus 1–2 verified-skill clauses.
- 6 past drives (last 6 months) with applications through all stages and offers, consistent with past outcomes.
- FAIRNESS DEMO DRIVE: one completed drive ("Kavach Fintech – Analyst") where the shortlist rate for female applicants is ~0.6× the male rate (impact ratio < 0.8) while other groups are fine.
- invites: 20 companies with statuses mixed (sent/clicked/accepted/declined).
- workshops: 1 past "SQL Bootcamp" with before_pct 60, after_pct 25 for CSE batch 2027.
- approvals: 3 pending items (an AI shortlist, an eligibility override request, a slot allocation) so the queue isn't empty.
- appeals: 2 pending.
- market_trends (global): synthetic monthly demand_pct for the last 12 months for top 40 skills, with Docker, Kubernetes, GenAI/LLM-related, TypeScript rising; jQuery/PHP falling. source = 'seed' (will be replaced by real dataset in Phase 13).

7. HERO student — Rahul Sharma, rahul@sie.demo, CSE batch 2027, cgpa 7.4, 0 backlogs, target_role "backend".
- Sources rows for github/leetcode/codeforces using env HERO_GITHUB_USERNAME / HERO_LEETCODE_USERNAME / HERO_CODEFORCES_HANDLE, consent_on true, but NO evidence/skills seeded for these (they will be ingested live in the demo).
- Claimed skills only (origin resume): Python, Java, SQL, Docker, REST APIs, React.
- One previous mock attempt: aptitude 21/30, coding 12/20, interview 11/20, weak_topics ["sql","problem-solving"].
- Make him eligible for 3 upcoming drives and ineligible for 1 (cgpa rule 7.5) so the appeal flow can be shown.

8. College B: 40 students, 3 companies, 2 drives, minimal data — only to show isolation.

9. After seeding, print a summary table (counts per table per college) and the demo login list. Write the logins to docs/demo-logins.md.

10. scripts/reset-demo.ts: calls admin_reset_demo() then runs the seed. Must finish in < 2 minutes.

Output: files, exact commands, and the printed summary.
```

### Manual steps
1. Decide the **hero GitHub account** (yours or a fresh one) with 2–3 real repos in Python/Java + one with a Dockerfile; set `HERO_GITHUB_USERNAME`, `HERO_LEETCODE_USERNAME`, `HERO_CODEFORCES_HANDLE` in `.env.local`. **Don't put any SQL project in it yet** — you'll push one live during the demo to flip SQL to Verified.
2. Add `DEMO_PASSWORD` to `.env.local`.
3. `npm run db:push` (for 0005_reset.sql) then `npm run seed`.
4. Spot-check in Supabase Table Editor: students (~340), student_skills, drives, approvals; log in test via Supabase Auth → Users shows demo emails.
5. Confirm `ml/training_data.csv` exists (~900 rows).

### Done when
- Seed summary prints with no errors; `docs/demo-logins.md` exists; `npm run reset:demo` works twice in a row.

---

## Phase 4 — Auth, roles, identity linking, consent & onboarding APIs

**What it's for:** Makes login and permissions real at the API level. Every route will know who is calling (student / officer / recruiter / admin) and which college they belong to. Students can link GitHub and LinkedIn with OAuth. **OAuth here is used only to prove the account is theirs, with no repo permissions**; their public repos are read later with our server token, which is the least-privilege approach the PS asks for. Students also get the onboarding form API, per-source consent toggles (turning one off deletes that source's evidence and downgrades the skills it proved), and a privacy endpoint. Shared helpers for audit, approvals and notifications are added for every later phase. A bare, dev-only test page lets you click through login and GitHub linking before the real frontend exists.

### Prompt
```
Read CLAUDE.md, /docs/plan.md (sections 1.1, 1.4, 5, 6.10) and the Project notes in /docs/except_frontend.md. Phases 0–3 are done: schema, RLS, seed and demo logins exist (see docs/demo-logins.md).

TASK: Auth + roles + identity linking + consent/onboarding APIs. Backend only, plus one throwaway dev page.

1. Session handling (Next.js 16)
- Next 16 renamed middleware.ts to proxy.ts. Check node_modules/next docs and use whichever this version expects. Refresh the Supabase session on every request using @supabase/ssr (the standard cookie refresh pattern). Do not do role checks in the proxy; do them in route handlers via getAuthContext/requireRole.
- Route handler GET /auth/callback: exchanges the OAuth ?code for a session (exchangeCodeForSession), then calls the identity sync (below) and redirects to ?next (default /dev).
- Ensure getAuthContext() reads role/college_id/university_id from app_metadata (set by the seed) and also loads the profiles row. Return 403 if app_metadata and profiles disagree.

2. Shared server helpers (src/lib/)
- audit.ts: audit({collegeId, actorId, actorType: 'user'|'agent'|'system', action, entity, entityId, payload}) -> calls log_audit via admin client. Use it for every action in this and later phases that isn't already covered by DB triggers (e.g. logins, profile views, exports, consent changes).
- approvals.ts: proposeAction({collegeId, type, payload, proposedBy}) -> inserts approvals row (pending) + audit + notification to all officers of that college; decideAction(id, decision 'approved'|'rejected'|'overridden', note, ctx) -> officer-only, updates row, audits, and returns the payload so the caller can execute it. Export a registry type so later phases register executors per approval type (e.g. 'shortlist', 'risk_flag', 'slot_allocation', 'eligibility_override').
- notify.ts: notify(userIds[], {title, body, link}) -> inserts notifications (email sending comes in Phase 16; leave a hook).

3. API routes (all JSON via withHandler; zod-validated; role-guarded)
- GET  /api/me -> { profile, role, college, student? (own row), sources[], counts }.
- GET  /api/me/notifications ; PATCH /api/me/notifications/:id (mark read).
- PUT  /api/students/me/profile (student) -> onboarding form: full_name, dob, roll_no, branch, batch, pct_10, pct_12, cgpa, active_backlogs, past_backlogs, target_role (validate ranges: cgpa 0–10, pct 0–100, backlogs >= 0, batch 2024–2030, branch from an enum list). Optional fairness block { gender, category, fairness_consent: true } — store gender/category ONLY if fairness_consent is true; otherwise null them. If the computed is_minor is true, set a flag parent_consent_required in the response (the P2 parent flow can come later).
- GET  /api/students/me/privacy -> consents per source, share_consents per company, last 50 profile_views of me (recruiter company + time), and a plain-language list "what we store and why" (static text per data category).
- PATCH /api/students/me/sources/:type { consent_on: boolean } -> turning OFF: set consent_on false, revoked_at now, delete evidence rows from that source, recompute affected student_skills (any skill whose evidence_ids are now empty goes back to 'claimed' with confidence 0.2; write skill_state_history with reason 'consent revoked'), audit. Turning ON: consent_on true, consent_granted_at now (ingestion runs in Phase 5).
- DELETE /api/students/me/sources/:type -> same as OFF, plus delete the sources row and unlink the auth identity if it is github/linkedin (supabase.auth.unlinkIdentity).
- PUT  /api/students/me/share-consents/:companyId { granted } -> upsert share_consents, audit.
- POST /api/students/me/identities/sync -> reads the user's auth identities (supabase.auth.getUser().identities). For provider 'github' upsert sources(type github, handle = identity_data.user_name, owner_verified true, consent_on true). For provider 'linkedin_oidc' upsert sources(type linkedin, handle = identity_data email or name, owner_verified true, consent_on true). Audit 'identity_linked'.
- GET  /api/officer/overview (officer/college_admin/dept_coord) -> quick counts for their college (students, verified skills, pending approvals, pending appeals, upcoming drives). dept_coord sees only their dept's students.
- GET  /api/approvals?status=pending ; POST /api/approvals/:id/decide { decision, note } (officer/college_admin).
- GET  /api/audit?entity=&limit= (officer/college_admin) ; GET /api/audit/verify -> calls verify_audit_chain for the caller's college.
- GET  /api/university/rollup (univ_admin) -> from v_university_rollup.
Use the USER client (RLS) for reads wherever possible so tenant isolation is enforced by the DB; use the admin client only where the operation needs it (identity unlink, cross-table recompute) and always scope by ctx.collegeId.

4. OAuth configuration in code
- GitHub linking from the client must use supabase.auth.linkIdentity({ provider: 'github', options: { redirectTo: APP_URL + '/auth/callback?next=/dev', scopes: 'read:user' } }). Read:user only: NO repo scope (least privilege; we read public repos with the server GITHUB_TOKEN).
- LinkedIn: provider 'linkedin_oidc', scopes 'openid profile email'.
- Document in README the exact Supabase dashboard settings needed (see manual steps).

5. Dev test page (throwaway, unstyled, dev-only)
- src/app/dev/page.tsx (client component), rendered only when NODE_ENV !== 'production' (otherwise notFound()). Contents: email+password login form, logout, buttons "Link GitHub" / "Link LinkedIn" (linkIdentity), "Sync identities" (POSTs the sync route), and a <pre> showing GET /api/me. Plus a box to call any GET API path and show the JSON. No styling work.

6. API smoke test: scripts/test-api.ts (npm "test:api")
- Logs in as each demo user (supabase-js signInWithPassword with DEMO_PASSWORD), calls the routes with the session cookie/bearer, and asserts: student gets own /api/me and 403 on /api/officer/overview; officer@sie sees SIE counts and officer@wit sees WIT counts (different numbers); recruiter gets 403 on officer routes; univ_admin gets rollup with 2 colleges; consent OFF on a seeded student's github removes its evidence and downgrades skills (then turn it back ON and re-run seed is NOT required: restore by re-inserting the removed rows from a snapshot the test took). /api/audit/verify returns ok for SIE.
- Make the route handlers accept either cookies or an Authorization: Bearer <access_token> header so the script works (create the user client with the bearer token when present).
Print PASS/FAIL per check.

Keep typecheck and lint passing. Output: files changed/created, the route list, and test:api results.
```

### Manual steps
**A. Supabase URL settings:** Authentication → **URL Configuration**:
- Site URL: `http://localhost:3000`
- Redirect URLs: add `http://localhost:3000/**`

**B. Allow linking:** Authentication → **Sign In / Providers** → turn ON **"Allow manual linking"**. Keep "Confirm email" off.

**C. GitHub OAuth App** (for "Link GitHub"):
1. github.com → Settings → Developer settings → **OAuth Apps** → **New OAuth App**
2. Name `Placify Dev`; Homepage `http://localhost:3000`; **Authorization callback URL** `https://yauugbauqbgaulbvnjuu.supabase.co/auth/v1/callback`
3. Register → copy **Client ID** → **Generate a new client secret** → copy it
4. Supabase → Authentication → Sign In / Providers → **GitHub** → enable, paste Client ID + Secret → Save
5. Also put them in `.env.local` as `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET`

**D. LinkedIn (optional, P1 — skip if short on time):**
1. linkedin.com/developers → Create app (it needs a LinkedIn Page; create a quick "Placify Demo" page if you don't have one)
2. Products tab → add **"Sign In with LinkedIn using OpenID Connect"**
3. Auth tab → add redirect URL `https://yauugbauqbgaulbvnjuu.supabase.co/auth/v1/callback` → copy Client ID/Secret
4. Supabase → Providers → **LinkedIn (OIDC)** → enable, paste → Save

**E. Test:**
1. `npm run test:api` → all PASS
2. `npm run dev` → open `http://localhost:3000/dev` → log in as `rahul@sie.demo` → **Link GitHub** (use the hero GitHub account) → you return to /dev → **Sync identities** → `/api/me` shows a github source with `owner_verified: true`.

### Done when
- `test:api` all PASS; Rahul's GitHub is linked and verified via /dev; `/api/audit/verify` returns ok.

---

## Phase 5 — Evidence ingestion connectors + ownership checks

**What it's for:** Pulls real evidence from each source the student has consented to, and stores it as evidence rows the verification engine (Phase 6) will turn into Verified skills:
- **GitHub:** repos, languages, dependency files, Dockerfiles/CI, and commit-history coherence (the PS's anti-cheating signal, used instead of AI-detection).
- **LeetCode:** solved counts by topic tag.
- **Codeforces:** rating plus the tags of accepted problems.
- **Credly / Coursera:** badge and certificate checks with name matching.
- **LinkedIn / resume:** imports that are always Claimed only.
- **Manual uploads:** lab work, competition certificates and similar, which a mentor attests.

It also adds the bio-code ownership check, so nobody can claim someone else's LeetCode or Codeforces account. Every external response is cached, and recorded demo fixtures act as a fallback, so the live demo never dies on a rate limit.

### Prompt
```
Read CLAUDE.md, /docs/plan.md (sections 6.1, 7) and the Project notes in /docs/except_frontend.md. Phases 0–4 are done (auth, roles, consent APIs, helpers in src/lib/audit.ts, approvals.ts, notify.ts).

TASK: Build evidence connectors, ownership verification, uploads, and the sync orchestrator. Backend only (extend the /dev page with buttons only where noted).

0. Migration (next number)
- unique index on evidence(student_id, url) where url is not null (so syncs upsert instead of duplicating).
- http_cache(key text pk, status int, body jsonb, fetched_at timestamptz) service-role only, used by all connectors (TTL per connector).
- Supabase Storage: private bucket "evidence" (max 10 MB, pdf/png/jpg/zip). Storage policies: a student can upload/read under evidence/<their uid>/; officers can read their college's students' files (via a helper function); nobody else.
- evidence: add column status text default 'accepted' check in ('accepted','pending_attestation','rejected'), attested_by uuid null, attested_at null.

1. Connectors (src/lib/connectors/*.ts). Each exports fetchX(handle | input) -> normalized result, uses a shared fetchJSON/fetchText with http_cache (key = url + body hash), timeout 10s, 1 retry, User-Agent "PlacifyPlacementBot/1.0". On network failure or 403/429, fall back to data/fixtures/<connector>/<handle>.json if it exists and mark result.source = 'fixture'.
- github.ts (server GITHUB_TOKEN, public data only — never use a user OAuth token): list public repos for the user (up to 30, sorted by pushed_at). Skip forks entirely. For the 12 most recently pushed: languages (bytes), git tree (recursive, truncated OK) to detect files (Dockerfile, docker-compose*, .github/workflows/*, *.sql, requirements.txt, pyproject.toml, package.json, pom.xml, build.gradle, go.mod, Cargo.toml, *.ipynb, k8s manifests), parse dependency files (package.json deps+devDeps names, requirements.txt names, pyproject deps, pom.xml artifactIds), commits authored by the user (GET /repos/{o}/{r}/commits?author={handle}&per_page=100) -> commitCount, firstCommit, lastCommit, distinctDays. Compute coherence per repo: { commitCount, distinctDays, spanDays, singleDumpRisk: commitCount <= 2 && repo size large } and a coherenceScore 0–1 (more commits spread over more days = higher). TTL 6h. Respect X-RateLimit-Remaining (stop and return partial with a warning below 50).
- leetcode.ts: POST https://leetcode.com/graphql (headers: Content-Type json, Referer https://leetcode.com, User-Agent) with matchedUser(username){ username profile{ aboutMe ranking realName } submitStatsGlobal{ acSubmissionNum{ difficulty count } } tagProblemCounts{ advanced{tagName tagSlug problemsSolved} intermediate{tagName tagSlug problemsSolved} fundamental{tagName tagSlug problemsSolved} } } and recentAcSubmissionList(username, limit: 20){ title titleSlug timestamp }. TTL 12h. Normalize to { totalSolved, byDifficulty, byTag: {slug: count}, aboutMe, lastAcceptedAt }.
- codeforces.ts: official API user.info?handles=, user.rating?handle=, user.status?handle=&from=1&count=1000. Normalize { rating, maxRating, rank, contests, acceptedByTag: {tag: count}, profileFields: {firstName, lastName, organization, city} }. TTL 12h.
- credly.ts: try GET https://www.credly.com/users/{username}/badges.json; normalize badges { name, issuer, issuedAt, expiresAt, url, recipientName }. If that endpoint fails, support input = list of badge share URLs and fetch each badge page, extracting name/issuer/recipient from JSON-LD or og: meta. TTL 24h.
- coursera.ts: input = certificate URLs (coursera.org/verify/... or coursera.org/share/...). Fetch page, extract course title and learner name from og:title / JSON-LD / <title>. Result { url, course, learnerName, valid: boolean }. TTL 24h.
- linkedin.ts: (a) parse the LinkedIn data-export ZIP with jszip + papaparse: Skills.csv, Positions.csv, Education.csv, Certifications.csv, Projects.csv (handle missing files); (b) parse the "Save to PDF" profile with pdf-parse, then ONE generateJSON call to extract { skills[], positions[], education[], certifications[] }. Everything from LinkedIn is CLAIMED only.
- resume.ts: pdf-parse -> ONE generateJSON call -> { name, email, phone, education[{institute, degree, year, score}], skills[], projects[{title, description, tech[], url?}], experience[], certifications[] }. Returns suggested profile fields (never auto-overwrite academics) + claimed skills. Cache by file hash.
- Skill-name normalization helper src/lib/engines/taxonomy.ts: normalizeSkill(text) -> skill slug | null using data/skills.json names + aliases (case/punctuation-insensitive, e.g. "React.js" -> react). No LLM. Unknown names are dropped from skills but kept in evidence meta.

2. Ownership verification (bio-code) — for leetcode and codeforces
- POST /api/students/me/sources/:type/claim { handle } -> upsert sources(type, handle, owner_verified false, ownership_code = "QSR-" + 4 random uppercase alphanumerics, consent_on true). Return the code and instructions text ("Add QSR-7K2M to your LeetCode profile 'Summary/About me'" / "...to your Codeforces 'Organization' or first name field"), audit.
- POST /api/students/me/sources/:type/verify -> fetch profile bypassing cache; LeetCode: aboutMe contains code; Codeforces: any of firstName/lastName/organization/city contains code. On success owner_verified = true, audit 'ownership_verified'; else 422 with what was found.
- Credly/Coursera ownership = recipient/learner name fuzzy-matches the student's full_name (normalize, token-set ratio >= 0.8); store meta.name_match score.
- GitHub ownership = linked OAuth identity (Phase 4). A GitHub source without owner_verified can still be fetched, but its evidence gets meta.owner_verified=false.

3. Manual evidence + mentor attestation
- POST /api/students/me/evidence/upload (multipart: file, title, kind: 'lab'|'competition'|'certificate'|'project'|'other', claimed_skills: slug[]) -> store in bucket at evidence/<uid>/<uuid>.<ext>, insert evidence(type 'upload', status 'pending_attestation', meta {kind, claimed_skills, storagePath}); claimed skills inserted/kept as 'claimed'; notify the student's dept_coord(s) ("Attestation requested").
- GET /api/officer/attestations?status=pending (officer, college_admin, dept_coord — dept_coord only own dept) with signed URLs (10 min) to view files.
- POST /api/officer/attestations/:evidenceId { decision: 'accept'|'reject', skills: slug[], note } -> on accept: status accepted, attested_by/at, and insert a second evidence row type 'mentor' linked via meta.attests = evidenceId with meta.skills; audit. (Verification of those skills happens in Phase 6.)

4. Sync orchestrator (src/lib/connectors/sync.ts)
- syncSource(studentId, type) -> checks sources.consent_on (refuse if off), runs the connector, converts the normalized result into evidence rows (upsert by student_id+url):
  github: one 'repo' evidence per repo (url = repo html_url, title = repo name, meta = languages, files, deps, commits, coherence, owner_verified);
  leetcode: one 'leetcode' evidence (url = profile url, meta = normalized stats + owner_verified);
  codeforces: one 'codeforces' evidence (meta = rating + tags + owner_verified);
  credly: one 'badge' per badge; coursera: one 'cert' per cert (meta.name_match);
  linkedin/resume: one 'linkedin'/'resume' evidence + claimed student_skills (origin 'linkedin'/'resume', confidence 0.2) for normalized skills that the student doesn't already have.
  observed_at = the real activity date (repo pushed_at / last commit, lastAcceptedAt, badge issuedAt), NOT now() — expiry depends on it.
  Updates sources.last_synced, audits 'source_synced' with counts, then calls onEvidenceChanged(studentId) — export it from src/lib/engines/verification.ts as a no-op stub returning { changed: 0 } (Phase 6 implements it).
- Routes: POST /api/students/me/sync (all consented sources, sequential, returns per-source summary), POST /api/students/me/sources/:type/sync, POST /api/students/me/import/linkedin (multipart zip or pdf), POST /api/students/me/import/resume (multipart pdf), POST /api/students/me/sources/:type/certificates { urls: string[] } for credly/coursera URL input.
- POST /api/cron/sync (header x-cron-secret = env CRON_SECRET, add to env.ts optional) -> syncs up to 25 consented sources with last_synced older than 24h; returns summary. (Vercel cron config comes in Phase 18.)

5. Demo resilience
- scripts/record-fixtures.ts (npm "record:fixtures"): runs github/leetcode/codeforces connectors live for HERO_* handles and writes data/fixtures/<connector>/<handle>.json.
- Seed tweak (scripts/seed.ts): hero Rahul's github/leetcode/codeforces sources must start with owner_verified = false, ownership_code null, last_synced null — so linking GitHub and verifying bio-codes on stage visibly flips them. Keep test:api passing (adjust its expectations if needed).

6. /dev page additions (unstyled): buttons "Sync all", "Claim LeetCode", "Verify LeetCode", "Claim Codeforces", "Verify Codeforces", file inputs "Upload resume", "Upload LinkedIn export", "Upload evidence", and a box listing my evidence (GET /api/students/me/evidence — add this route: own evidence with type, title, url, observed_at, status, key meta).

7. Tests: scripts/test-connectors.ts (npm "test:connectors"): live-runs each connector for the HERO handles (skip ones not configured), prints a compact summary (repos/languages/files found, LeetCode totals + top tags, CF rating + top tags), asserts normalized shapes with zod, and runs normalizeSkill on 20 tricky inputs ("ReactJS", "node js", "Postgres", "C++", "sklearn", "K8s", ...). Extend test:api with: consent off -> sync refused (409); claim returns a QSR code; upload -> pending attestation -> officer accept -> mentor evidence row exists; dept_coord of another branch cannot see that attestation.

Keep typecheck, lint, test:rls, test:api passing. Output: files, routes, test:connectors output.
```

### Manual steps
1. Make sure the hero accounts are **public**: GitHub `Akarshakk` (2–3 Python/Java repos + one with a Dockerfile, **no SQL project yet**), LeetCode `aktheboss` (profile public), Codeforces `aktheboss`.
2. Add `CRON_SECRET=<any long random string>` to `.env.local`.
3. After the prompt finishes:
   `npm run db:push` → `npm run seed` → `npm run record:fixtures` → `npm run test:connectors` → `npm run test:api` → `npm run test:rls`
4. Try on `/dev` as Rahul:
   - Click **Claim LeetCode** and paste the shown `QSR-XXXX` into your LeetCode profile's About/Summary. Click **Verify LeetCode**.
   - Do the same for Codeforces, putting the code in the Organization field under Settings → Social.
   - Click **Sync all**. The evidence list should fill up.
5. Commit, including the `data/fixtures/` folder (it's the demo fallback).

### Done when
- `test:connectors` shows Rahul's repos, languages and files plus his LeetCode and Codeforces stats.
- Bio-code verification works for at least LeetCode.
- `test:api`, `test:rls` and `typecheck` all pass.

---

## Phase 6 — Verification engine (Claimed / Verified / Expired)

**What it's for:** The core of the PS. It turns evidence into skill states with **reasons a human can read**:
- A skill becomes Verified only with proof: owned repos with a real commit history, LeetCode/Codeforces stats, attested uploads, valid badges or certificates, or mock/quiz scores.
- Resume and LinkedIn entries never verify anything.
- A skill expires 12 months after its newest proof.

AI-code detection is never used. A suspicious "single-dump" repo is flagged for a walkthrough instead.

### Prompt
```
Implement src/lib/engines/verification.ts (replace the Phase 5 stub). Read /docs/plan.md 6.1 and data/skills.json `detect` rules.

1. Migration: student_skills add column explanation jsonb, expiring_soon bool default false.
2. recomputeStudentSkills(studentId) / onEvidenceChanged(studentId): load the student's accepted evidence + existing student_skills; for every skill in the taxonomy compute supporting signals:
   - repo evidence (only if meta.owner_verified): skill detected by languages (>= 5% of repo bytes or >= 3 KB), packages (dependency names), or files (detect.files). Counts toward Verified only if repo coherence passes (commitCount >= 3 across >= 2 distinctDays). Confidence 0.6 + 0.1 per extra qualifying repo + 0.1 if coherenceScore > 0.7 (cap 0.9). If the only signal is a singleDumpRisk repo: keep state 'claimed' with confidence 0.4 and reason "Repo has too little commit history — needs a walkthrough or live modification task".
   - leetcode (owner_verified): tag counts mapped via detect.leetcodeTags; >= 15 solved in mapped tags -> verified conf 0.7, >= 40 -> 0.85; DSA umbrella skills (data-structures, algorithms) verified at totalSolved >= 100 (0.8).
   - codeforces (owner_verified): rating >= 1200 -> DSA umbrella skills 0.8; tags with >= 10 accepted map like leetcode tags.
   - badge/cert: name_match >= 0.8 and not expired -> skills from normalizeSkill on title/issuer keywords, conf 0.7.
   - mentor evidence (accepted): its meta.skills, conf 0.7.
   - mock/quiz evidence (Phase 10 creates them): per-skill score >= 70% -> conf 0.8 (mock) / 0.6 (quiz).
   - resume/linkedin/manual self-claims: NEVER verify; keep 'claimed' at 0.2.
   Combine: confidence = max(signals) + 0.05 per additional independent source type (cap 0.98). expires_at = newest supporting observed_at + 12 months. state = verified if any qualifying signal and expires_at > now; expired if qualifying signals exist but all older than 12 months; otherwise claimed (only if the skill was claimed or has partial signals — don't create rows for skills with no claim and no signal). expiring_soon = verified and expires_at < now + 30 days.
   explanation = { state, confidence, summary (one plain-English sentence), reasons: string[], evidence: [{id, type, title, url, observed_at, contribution}], verified_at, expires_at, integrityNotes: string[] }.
   Upsert changed rows only; write skill_state_history (from, to, reason, evidence_id) for each state change; audit one 'skills_recomputed' row with counts. Return { changed, verified, expired, claimed }.
3. Hook: sync.ts already calls onEvidenceChanged; also call it after consent revoke (replace the Phase 4 downgrade logic with recompute) and after attestation accept.
4. POST /api/cron/expire (x-cron-secret): marks expired/expiring_soon for all students (SQL update, not per-student recompute) and notifies students whose skills expire within 30 days (once per skill).
5. Routes: GET /api/students/me/skills (grouped by category, with explanation), GET /api/students/me/skills/:slug, POST /api/students/me/skills/claim { slugs[] } (adds claimed, conf 0.2, origin 'self'), DELETE /api/students/me/skills/:slug (only if state claimed and origin self). Officer: GET /api/officer/students/:id/skills (college-scoped; dept_coord own dept).
6. npm "recompute" script: recompute for --student <email|id> or --all-with-evidence.
7. Tests (add vitest; npm "test:unit"): pure-function tests for the rules with in-memory evidence: python repo 10 commits/5 days -> verified; single dump repo -> claimed 0.4 + integrity note; resume-only -> claimed; 14-month-old evidence -> expired; leetcode 45 DP problems -> dynamic-programming verified 0.85; unverified-owner leetcode -> not verified; two source types -> confidence bonus. Plus an integration check in test:api: Rahul sync -> recompute -> at least Python verified with explanation.summary non-empty.
```

---

## Phase 7 — JD extraction, roles, gap analysis, explainable matching

**What it's for:** Reads company JDs into structured skill requirements. It shows each student their best-fit target companies and the skill gap for each, and shows officers which batch and branch best fits each company. Every match score is just "weighted % of required skills that are Verified", with the matched, unproven and missing skills listed. There are no hidden factors.

### Prompt
```
1. JD extraction: POST /api/officer/jds { company_id, role, text } or multipart PDF -> ONE generateJSON call -> { role, required_skills: [{ name, importance: 'must'|'nice' }], min_cgpa?, branches?, max_backlogs?, ctc_lpa?, location?, rounds?[] } -> normalize names with normalizeSkill (weights must 1.0, nice 0.5; unknown names kept in extracted.unmapped) -> jds.extracted. Also return a suggestedRule (eligibility rule JSON in the Phase 8 grammar) built from the criteria; do NOT apply it. Audit.
2. src/lib/engines/matching.ts:
   - requirementFromRole(roleSlug) from data/roles.json; requirementFromJd(jd).
   - match(studentSkills, requirement) -> { score 0-100 = sum(weight of VERIFIED skills)/sum(weights)*100, matched: [{slug, name, weight, confidence, topEvidence}], unproven: [claimed/expired required skills], missing: [required skills with no row], explanation: one plain sentence e.g. "Matches 5 of 7 required skills with proof; SQL and Docker are unproven." }. Claimed skills add 0 to the score. Deterministic, no LLM.
3. Student routes: GET /api/students/me/gap?role= ; GET /api/students/me/targets?role= -> up to 8 companies (upcoming drives' JDs first, then companies whose history shows hires for that role) sorted by score with the full match object each.
4. Priority skills: GET /api/students/me/priority-skills?role= -> ranked skills not yet verified, priority = roleWeight × (1 + share of upcoming JDs requiring it) × (1 + market rising boost from market_trends last-6-month slope, clamp 0..0.5) × (1 + share of college past hires in that role requiring it). Each item has a reason string listing the factors.
5. Officer: GET /api/officer/jds/:id/batch-match -> per (batch, branch): students count, count with score >= 70, avg score, top 5 missing skills; plus top 50 students with match objects (analytics only, not a shortlist). Must run as one SQL-assisted pass (load skills for the college once), < 3 s.
6. Tests: unit tests for match() (verified vs claimed weighting, missing vs unproven); test:api: Rahul targets returns Nimbus first-ish with gap list; officer batch-match returns CSE row.
```

---

## Phase 8 — Eligibility engine (versioned rules, reasons, appeals)

**What it's for:** Replaces spreadsheet filtering. Officers write rules once, and every decision records the rule version and the inputs it used, so it can be reproduced and appealed. Students see why they're eligible or not, in plain words, and can appeal. Officers resolve appeals with an audited override.

### Prompt
```
1. src/lib/engines/eligibility.ts: rule grammar { all?: Clause[], any?: Clause[] } (nestable); Clause = { field: 'cgpa'|'active_backlogs'|'past_backlogs'|'pct_10'|'pct_12'|'branch'|'batch', op: '>='|'<='|'>'|'<'|'=='|'!='|'in'|'not_in', value } | { skill: slug, state: 'verified', minConfidence?: number } | { roleMatch: { jdId?: uuid, role?: slug, minScore: number } }. zod schema for it. evaluate(student, skills, rule, ruleVersion) -> { eligible, clauses: [{ clause, passed, actual, expected, text }] } with human text like "CGPA 7.4 < 7.5 (rule v2)", "SQL not verified (rule v2)".
2. Officer routes: POST /api/officer/drives/:id/rules { rule } -> new version (immutable), sets drives.active_rule_id; GET /api/officer/drives/:id/rules (versions); POST /api/officer/drives/:id/evaluate -> evaluates all eligible-batch students of the college, inserts eligibility_decisions (rule_id, rule_version, inputs snapshot of the exact values used, eligible, failed_clauses); returns counts + diff vs previous version (gained/lost lists). Use bulk loading; < 5 s for 300 students.
3. Student: GET /api/students/me/drives -> published/upcoming drives with latest decision (eligible, reasons texts, rule_version), application stage if any. POST /api/students/me/appeals { decision_id, reason } (one open appeal per decision).
4. Officer: GET /api/officer/appeals?status ; POST /api/officer/appeals/:id/resolve { decision: 'approved'|'rejected', comment } -> approved inserts a new eligibility_decision eligible=true with inputs.override = { appeal_id, by, comment }; notify student; audit.
5. Re-evaluation: after onEvidenceChanged changes any skill, re-evaluate that student for published drives whose active rule has skill clauses (cheap, single student).
6. Tests: unit tests for every op + nesting + text output; test:api: Rahul ineligible for Orbitly with text containing "7.4 < 7.5", appeal -> officer approves -> /drives shows eligible via override; rule v3 created -> old decisions still reference v2.
```

---

## Phase 9 — Drives, applications, offers, approval executors

**What it's for:** The full drive workflow: create and publish drives, students apply with one click, an AI agent proposes shortlists with a reason for each student, the officer approves or edits them, rounds progress, and offers are recorded. Nothing touching candidacy happens without human approval.

### Prompt
```
1. Migration: applications add stage_history jsonb default '[]' (append {stage, at, by}) for time-to-shortlist; recruiter_feedback(id, college_id, application_id, recruiter_id, round, rating 1-5, comment).
2. Officer drive routes: POST /api/officer/drives (company_id, jd_id, title, drive_date, rounds [{name, type: 'aptitude'|'coding'|'interview'|'gd'|'hr', date}]), PATCH, POST /:id/publish (status published; notify currently-eligible students), POST /:id/complete.
3. Student: POST /api/students/me/drives/:id/apply (requires latest decision eligible for the active rule version, drive published, not already applied; stores resume_url null for now — Phase 17 fills it), POST /:id/withdraw. Offers: POST /api/students/me/offers/:id/respond { accept } -> accept sets students.outcome='placed', ctc_lpa.
4. Shortlisting agent (src/lib/agents/shortlist.ts): POST /api/officer/drives/:id/propose-shortlist { count?, minScore? } -> ranks applicants by Phase 7 match score against the drive JD (ties: more verified required skills, then higher confidence) -> proposeAction type 'shortlist' with payload { drive_id, students: [{id, name, score, reasons[]}], method: "explainable match score; no hidden factors" }. Register executor: on approve (optionally with an edited student list passed in decide), move those applications to 'shortlisted', append stage_history, notify students, audit; then call the fairness hook (Phase 14 implements; stub now).
   Extend POST /api/approvals/:id/decide to accept optional payloadOverride (officer edits), stored with the decision.
5. Round progression (human actions): POST /api/officer/drives/:id/stage { application_ids, stage: 'test'|'interview'|'rejected' }; POST /api/officer/applications/:id/offer { ctc_lpa } -> offers row + stage 'offer' + notify.
6. Recruiter feedback: POST /api/recruiter/applications/:id/feedback (only for drives the recruiter has access to).
7. Approval executor registry: wire 'shortlist' now; leave typed placeholders for 'risk_flag' (P12), 'slot_allocation' (P16), 'fairness_review' (P14).
8. Tests (test:api): apply blocked when ineligible; apply works for eligible; propose-shortlist creates a pending approval with reasons; approve with edited list -> only edited students shortlisted; offer -> student accepts -> outcome placed.
```

---

## Phase 10 — Mock Drive (aptitude, machine test, AI interview, report) + skill quizzes

**What it's for:** The PS's three-round practice drive. It ends in a per-student report covering scores per round, weak topics and where marks were lost. Strong scores become **new evidence** that can verify skills. Answers are graded on the server from the secret table, so nothing leaks.

### Prompt
```
1. src/lib/judge0.ts: runCode({ language: 'python3'|'cpp'|'java'|'javascript', source, tests[] }) -> per-test { passed, stdout, stderr, time }. Uses Judge0 (JUDGE0_URL/KEY, batch submissions, base64, poll with backoff) when configured. If NOT configured and NODE_ENV !== 'production': local dev runner (child_process, temp dir, 5 s timeout per test, python3/node only), result flagged runner:'local-dev'. If not configured in production: 503 "code runner not configured".
2. Mock flow (src/lib/engines/mock.ts + routes under /api/students/me/mock):
   - POST /start { role } -> mock_attempts row; draw 30 aptitude questions (10 quant/10 logical/10 verbal, mixed difficulty, avoid questions from the student's previous attempt), 2 coding problems matching role tags, 5 approved interview questions for the role. Store the drawn IDs in report.draw. Return SAFE content only (getQuestionsForStudent).
   - Round timing enforced server-side: aptitude 30 min, coding 60 min from round start (POST /:id/round/:name/start). Late submissions graded but flagged late.
   - POST /:id/aptitude/submit { answers: {qid: index} } -> grade with question_secrets; per topic and subtopic scores.
   - POST /:id/coding/:qid/run { language, source } -> sample tests only (shows outputs). POST /:id/coding/:qid/submit -> hidden tests; marks = 10 × passed/total rounded to 0.5; store per-test pass/fail labels (no hidden inputs returned).
   - POST /:id/interview/:qid/answer { answer } -> ONE generateJSON per answer with question, idealPoints, rubric -> { score 0-3, covered[], missed[], feedback } -> scaled to 4 marks each (20 total). Cache by hash.
   - POST /:id/complete -> report { rounds: {aptitude {score,max,byTopic}, coding {score,max,perProblem}, interview {score,max,perQuestion}}, weakTopics (topic < 60% mapped to skill slugs), marksLost: [plain strings e.g. "Lost 4 marks on SQL joins questions", "Failed 3 hidden edge-case tests on Problem 2"], summary (one LLM sentence, cached) }. Insert one 'mock' evidence row with meta.skillScores {slug: pct} -> onEvidenceChanged (>= 70% verifies via Phase 6 rule). Audit.
   - GET /api/students/me/mock (history) and /:id (report).
3. Officer (Mock Drive setup): GET/POST/PATCH /api/officer/questions (college-scoped questions + secrets), POST /api/officer/questions/generate-interview { role, count } -> Gemini generates questions with idealPoints+rubric stored approved=false; PATCH approve; GET /api/officer/mock/reports?batch (list) and per student.
4. Skill quiz re-verification: POST /api/students/me/quiz/start { skill } -> 10 MCQs: reuse existing quiz questions for that skill if >= 10 exist, else ONE generateJSON to create 15 and store them (type 'aptitude', topic = skill slug, college_id null, approved = true, flagged meta.generated=true for officer review) with secrets. POST /quiz/:id/submit -> >= 70% inserts 'quiz' evidence meta.skillScores -> recompute.
5. Tests: unit tests for aptitude grading and marks rounding; test:api: Rahul start -> content has no answer keys -> submit aptitude -> run sample code with the reference solution (local runner) -> submit -> interview answer (1 live LLM call max) -> complete -> report has weakTopics; mock evidence created.
```

---

## Phase 11 — Personal learning path (tasks that create new proof)

**What it's for:** Builds each student's roadmap from their latest mock report and skill gap. Every node has curated links (never AI-invented URLs) and a task that **produces new evidence**, such as a mini-project pushed to GitHub that we then detect. Finishing it re-verifies the skill, and the last step is a mock retake.

### Prompt
```
1. Create data/skill-prereqs.json (e.g. sql -> postgresql/mysql; python -> pandas/numpy/flask/django/fastapi; javascript -> react/node-js; html/css -> react; docker -> kubernetes; statistics -> machine-learning) and data/project-briefs.json (~40 briefs keyed by skill slug: { title, brief (3-4 lines), acceptance: plain text, detect: { files?, packages?, languages? } } e.g. sql: "Library DB: schema.sql + 10 queries.sql with joins/group-by", detect files ["*.sql"]). Deterministic, no LLM.
2. src/lib/engines/learning-path.ts build(studentId, role): candidates = weak topics from latest completed mock + missing/unproven/expiring role skills (Phase 7 match); priority = roleWeight × gapSeverity (missing 1.0, unproven 0.7, expiring 0.5, weak-topic bonus +0.3) × (1 + market rising boost); order by priority, respecting prerequisites; max 8 skill nodes. Each node: resources (resources.json, 1-3), tasks: study (self-marked), practice (link), project (from project-briefs) or quiz (Phase 10) if no brief exists; final node: retake mock. Output graph JSON for React Flow { nodes:[{id, type:'skill'|'task'|'milestone', data}], edges } + path_tasks rows. Store learning_paths.graph.
3. Routes: GET /api/students/me/path?role, POST /api/students/me/path/regenerate, POST /api/students/me/path/tasks/:id/complete { repo_url? }:
   - study/practice: mark done (no verification value; say so in response).
   - project: require repo_url owned by the student's linked GitHub handle; fetch that repo only (github connector, bypass cache), check the brief's detect rule; if satisfied -> upsert repo evidence -> onEvidenceChanged -> task done + linked evidence_id; else 422 with what was missing ("No .sql files found").
   - quiz: done when a passing quiz evidence exists for the skill.
   Return the updated node status (skill node turns 'verified' when the skill state is verified).
4. Officer: GET /api/officer/paths/summary?batch -> completion distribution, most common stuck skills.
5. Tests: unit tests for ordering/prereqs; test:api: Rahul path contains an SQL node with a project task; completing it with a repo URL lacking .sql -> 422.
```

---

## Phase 12 — Predictive placement agent (explainable logistic regression)

**What it's for:** Forecasts the batch placement rate and flags students who are likely at risk, each with their top 3 plain-language reasons. Flags go to the officer as **one approval**, and students are only notified after a human checks the list. The model is trained on the seeded synthetic history and labelled as such.

### Prompt
```
1. scripts/train-risk.ts (npm "train:risk"): reads ml/training_data.csv, standardizes features [cgpa, active_backlogs, verified_coverage, mock_avg, mock_trend, path_completion, days_since_evidence, shortlist_rate], trains L2 logistic regression by batch gradient descent (deterministic seed), 80/20 split stratified; reports accuracy, AUC, Brier, 5 calibration bins; writes ml/risk_model.json { version, trainedAt, features, means, stds, coef, intercept, metrics, note: "Trained on synthetic demo data; retrain on the college's real history at pilot" }. Also ml/train_risk.py (optional sklearn cross-check, not used at runtime).
2. src/lib/engines/risk.ts: featuresFor(studentId) computed from DB (verified_coverage for target role via Phase 7, mock avg + trend from mock_attempts, path completion, days since newest evidence, shortlist rate from applications); predict -> prob_placed; band High risk < 0.4, Medium 0.4-0.65, Low > 0.65; reasons = top 3 most negative contributions (coef × z) in plain words ("No verified SQL/Backend skills (coverage 20%)", "Mock scores falling over last 2 attempts"). Batch forecast = mean prob with bootstrap 90% interval.
3. Agent: POST /api/officer/risk/run { batch } -> computes all students, upserts risk_scores (approval_id null, notified_at null), creates ONE proposeAction 'risk_flag' { batch, forecast, interval, highRisk: [{student_id, name, prob, reasons}] }. Executor (on approve, payloadOverride may remove students): set approval_id + notified_at for approved students, notify each with a gentle message + link to their gap report (no word "failing"), optional mentor assignment POST /api/officer/students/:id/mentor { mentor_id }. Audit.
4. RLS: students may read their own risk_scores ONLY where notified_at is not null (migration). Officers read their college's.
5. Routes: GET /api/officer/risk?batch (forecast + list + model version), GET /api/officer/risk/model (metrics, features, note).
6. Tests: unit tests for predict/contributions; train:risk prints AUC > 0.7 on the seed data; test:api: run -> one pending risk_flag approval; student cannot see their score before approval; after approval they can and got a notification.
```

---

## Phase 13 — Industry skill-gap agent + workshops

**What it's for:** Compares market demand for each skill with the share of the batch that has it Verified, raises alerts like "Docker in 40% of jobs, only 9% of your batch", and suggests workshops ranked by how critical the gap is. A workshop records a before snapshot so its impact (SQL 60% → 25% weak) can be shown afterwards.

### Prompt
```
1. scripts/import-jobs-csv.ts (npm "import:jobs -- <path.csv>"): flexible column mapping (auto-detect title, description/skills, posted date columns; CLI overrides), extracts skills by scanning text for taxonomy names/aliases with word boundaries (no LLM), aggregates monthly demand_pct per skill (share of postings mentioning it) -> market_trends source 'kaggle' (upsert by skill, month, source). Prints top 20 skills and rising ones.
2. Optional src/lib/connectors/adzuna.ts (only if ADZUNA keys set): country 'in', query per role name, up to 3 pages, same keyword extraction -> market_trends source 'adzuna' for the current month. Route POST /api/officer/market/refresh.
3. src/lib/engines/market.ts: demand(skill) = 0.5 × share of this season's jds.extracted requiring it + 0.3 × latest adzuna (if present, else redistribute) + 0.2 × latest trend (kaggle or seed); rising = slope over last 6 months > threshold; supply(skill, batch) = % of batch with verified skill.
4. Agent POST /api/officer/market/scan { batch } -> list [{skill, demandPct, supplyPct, gap, rising, studentsAffected}] sorted by criticality = gap × demand × studentsAffected; for gap >= 25 pts create notifications to officers ("Docker: 40% demand vs 9% verified in CSE-2027") deduped per week; returns workshop suggestions. Audit as agent.
5. Workshops: POST /api/officer/workshops { skill, title, date, batch, branch? } stores before_pct (current % NOT verified in that cohort); GET /api/officer/workshops -> each with live after_pct and delta. 
6. Tests: unit tests for keyword extraction (aliases, word boundaries: "Go" vs "Google"); test:api: scan returns docker with gap >= 25 on seed data; seeded SQL Bootcamp shows 60 -> 25.
```

---

## Phase 14 — Fairness check (four-fifths impact ratios)

**What it's for:** Checks every drive stage (eligible → shortlisted → offered) for adverse impact by gender, category, branch and college tier. Any group selected at under 80% of the best group's rate is flagged for officer review. Attributes come only from consenting students, are never used by any model, and small groups are suppressed.

### Prompt
```
1. src/lib/engines/fairness.ts: analyze(driveId) -> for stages eligible (pool: batch students with decisions), shortlisted (pool: applicants), offered (pool: shortlisted): per attribute (gender, category, branch; college tier when run at university level) groups -> { n, selected, rate, impactRatio = rate / max rate }, suppressed if n < 10 or < 2% of pool ("insufficient data"), flagged if impactRatio < 0.8; intersectional gender×category only where every cell n >= 10; Fisher exact or chi-square p-value for flagged groups (simple implementation). Only students with fairness_consent count; report consent coverage %.
2. Routes: GET /api/officer/fairness?drive_id ; GET /api/officer/fairness/summary (all drives: worst ratio per attribute, flags count); GET /api/university/fairness (univ_admin, tier comparison, aggregates only).
3. Hook: after shortlist executor and after offers are recorded -> analyze; if any new flag -> proposeAction 'fairness_review' { drive_id, flags, methodology } + notify officers. Executor: officer acknowledges with note (no automatic changes to selections).
4. Methodology text constant (returned with every result): four-fifths rule of thumb (29 CFR 1607.4(D)), inspired by NYC Local Law 144 bias audits and EU AI Act high-risk obligations; attributes collected with consent, used only in aggregate, never as model inputs; a flag is a prompt for human review, not proof of discrimination.
5. Tests: unit tests (ratios, suppression); test:api: seeded Kavach Fintech – Analyst drive -> gender flagged with ratio ≈ 0.54, category not flagged; recomputing on a fair drive -> no flags.
```

---

## Phase 15 — KPIs, heatmap, reports, NAAC/NIRF export

**What it's for:** Gives officers one place for the numbers: the PS's KPIs, a skill heatmap by batch × branch with an AI summary, and Excel/PDF exports, including a one-click **NAAC/NIRF-ready workbook** where every placement links back to its offer record and audit hash.

### Prompt
```
1. Migration: SQL views/functions (security invoker, college-scoped via RLS) to keep queries fast: v_kpis per batch -> placement_rate, verified_skill_coverage (avg % of target-role skills verified), gap_closure_rate (skills moved to verified in the last 90 days ÷ (that + still-unverified role skills)), shortlist_to_offer, median time_to_shortlist (days, from stage_history), recruiter_engagement (profile_views + feedback per recruiter per 30 days); fn_heatmap(batch, branch?) -> skill × branch % verified for the top 25 demanded skills.
2. Routes: GET /api/officer/kpis?batch ; GET /api/officer/heatmap?batch&branch -> matrix + ai_summary (ONE generateJSON cached by data hash: 3 bullet insights + 2 suggested interventions); GET /api/officer/mock/summary?batch (avg per round, top weak topics, students needing help, before-vs-after for students with >= 2 attempts).
3. Exports (SheetJS from the CDN build; stream as attachments; audit each export):
   - /api/officer/export/heatmap.xlsx, /students.xlsx (no gender/category columns), /at-risk.xlsx (only approved risk flags), /mock-report.xlsx.
   - /api/officer/export/report.pdf: 2-page summary (KPIs, heatmap top gaps, workshops impact) using pdfkit (add dep).
   - /api/officer/export/naac.xlsx: sheets "5.2.1 Placement" (year, outgoing students, placed, %; annex with name, programme, employer, CTC), "5.2.2 Higher studies", "5.2.3 Competitive exams", "NIRF GO" (per programme × last 3 years: graduating, placed, median salary LPA, higher studies), "Branch outcomes", "Evidence" (each placement -> offer id, application id, latest audit_log hash for that offer). Data from past batches 2024–2026 + current outcomes.
   - /api/university/export/rollup.xlsx (univ_admin; aggregates only).
4. Tests: test:api: kpis returns numbers in range; heatmap has SQL low for CSE-2027; naac.xlsx downloads and has the 6 sheets (parse it back with xlsx in the test); students.xlsx has no gender column.
```

---

## Phase 16 — Communications: bulk invites, smart invite link, slot allocation, calendar

**What it's for:** Lets the officer invite all previous companies in one click. Each company gets a unique link where it accepts and picks **clash-free** slots. A scheduler agent proposes a slot, the officer approves it, the drive lands on the shared calendar, and a calendar invite goes out. Email works without a Resend key (an outbox fallback), so nothing blocks the demo.

### Prompt
```
1. Migration: outbox(id, college_id, to_email, subject, html, status 'queued'|'sent'|'failed', provider, provider_id, created_at, sent_at); email_templates(id, college_id, name, subject, html with {{company}}, {{college}}, {{invite_link}}, {{contact}}).
2. src/lib/mail.ts sendMail({to, subject, html, ics?}) -> Resend if configured, else provider 'outbox' (insert + console.info). Always records to outbox. notify.ts: optional email for important notifications (rate-limited 20/min).
3. Invites: POST /api/officer/invites/send { company_ids? | allPrevious: true, template_id } -> invite tokens (nanoid 24), status 'sent', mail each. GET /api/public/invites/:token (no auth; token is the credential) -> marks 'clicked' once; returns college, company, roles hint, and available slots for the next 10 weeks (weekdays, excluding dates that already have a drive/workshop/holiday list in data/holidays.json). POST /api/public/invites/:token/respond { accept, preferredSlots: date[] (1-3), roles[], headcount, ctcRange, contact, jdText? } -> stores, status accepted/declined; if jdText, create jds row (extraction from Phase 7).
4. Scheduler agent: on accept -> pick the earliest preferred slot with no clash (re-check) -> proposeAction 'slot_allocation' { invite_id, company, slot, alternatives }. Executor: create drive (status draft) on that date, send confirmation mail with .ics attachment (write a small ICS builder), notify officers. If all preferred slots clash, propose the nearest free date and say so.
5. POST /api/officer/invites/parse-reply { company_id, text } -> ONE generateJSON -> { decision, dates[], roles[], headcount, contact } returned as an editable draft (not saved); POST /api/officer/invites/:id/apply-reply { ...draft } runs the same path as respond.
6. Calendar: GET /api/calendar?from&to -> events (drive dates + round dates, workshops, invite-held slots) scoped by role: officer = college; recruiter = only their company's drives; student = drives they applied to + their batch's workshops. src/lib/engines/calendar.ts clash detection reused by the scheduler.
7. Tests: test:api: send invites -> outbox rows; public GET marks clicked; respond accept -> pending slot_allocation; approve -> drive draft exists + outbox has .ics mail; clash avoided when the preferred date already has a drive.
```

---

## Phase 17 — Recruiter search + resume generator (PDF + Open in Overleaf)

**What it's for:** Recruiters (with officer-approved access) search by verified skills, and every result shows **why** the student matched, with evidence links. Only students who consented are visible, and every profile view is logged for the student's privacy page. It also generates each student's resume from their profile (verified skills first, tailored to the JD) as a PDF and as LaTeX with "Open in Overleaf".

### Prompt
```
1. Officer: POST /api/officer/recruiters/:id/access { drive_id, grant: boolean } (audit). Recruiter: GET /api/recruiter/drives (accessible drives).
2. GET /api/recruiter/search?skills=sql,python&minConfidence=0.6&branch&batch&drive_id -> uses the USER client so RLS limits results to accessible + consented students; per result: name, branch, batch, cgpa, matchedVerified [{skill, confidence, topEvidence {title,url}}], unproven, missingRequested, why (one sentence). Sort: number of requested skills verified desc, then mean confidence desc — return sortExplanation. No other scoring.
3. GET /api/recruiter/students/:id -> profile + verified skills with explanations + evidence list (public links only, no uploads) ; inserts profile_views; audit 'profile_viewed'.
4. POST /api/recruiter/drives/:id/shortlist { student_ids, note } -> proposeAction 'shortlist' (proposedBy 'recruiter:<id>') -> officer approves via the Phase 9 executor. POST /api/recruiter/drives/:id/requirements { text } -> jds row + extraction.
5. Resume engine src/lib/engines/resume.ts: buildResumeData(studentId, { jdId? }) -> header (name, email, links from sources), education (cgpa, 10th/12th), skills grouped (verified first; claimed listed only if includeClaimed=true, never marked verified), projects from repo evidence (top 4 by JD relevance/coherence: name, 1-line description, tech from languages/deps, url), achievements (LeetCode solved, CF rating, badges/certs), JD-tailored ordering by match weights. Renderers: toLatex(data) (original clean one-page template written by you, escape LaTeX special chars), toPdf(data) with pdfkit (same layout, no LaTeX needed).
6. Routes: GET /api/students/me/resume.pdf?jd_id ; GET /api/students/me/resume.tex?jd_id ; GET /api/students/me/resume/overleaf?jd_id -> returns a tiny HTML page with an auto-submitting form POST to https://www.overleaf.com/docs with field encoded_snip = URL-encoded LaTeX (and snip_name). On apply (Phase 9 route) generate the PDF, upload to storage evidence/<uid>/resumes/<application>.pdf, store applications.resume_url.
7. Tests: test:api: recruiter without access -> 0 results; grant + student consent -> result with why + evidence; profile view appears on student's privacy endpoint; resume.pdf returns application/pdf > 2 KB; resume.tex contains \section and escapes '&' and '%'; overleaf route returns a form posting to overleaf.com/docs.
```

---

## Phase 18 — Hardening, crons, API docs, demo checks

**What it's for:** Final backend polish:
- scheduled jobs,
- per-user limits on AI routes,
- a complete API reference for whoever builds the frontend,
- isolation tests extended to every new table,
- one command that runs every test,
- a demo pre-flight check that confirms the whole storyline is ready.

### Prompt
```
1. vercel.json crons (daily only — Hobby plan): /api/cron/sync, /api/cron/expire; cron routes also accept Vercel's Authorization: Bearer CRON_SECRET.
2. Rate limiting: migration rate_limits(key, window_start, count); helper limit(userId, bucket, max, windowSec) applied to LLM-backed routes (interview answer 30/h, quiz generate 5/h, jd extract 30/h, parse-reply 20/h, heatmap summary 10/h) -> 429 with retry-after.
3. Security pass: grep every createAdminClient usage and make sure each query is scoped by ctx.collegeId (fix any that aren't); ensure no route returns question_secrets content to students/recruiters; ensure SUPABASE_SERVICE_ROLE_KEY/GEMINI key are never imported into client components (add an eslint rule or a build-time check); validate all uuid params with zod.
4. Extend supabase/tests/tenant_isolation.sql to every table added after Phase 1 (outbox, email_templates, recruiter_feedback, rate_limits, http_cache, question_secrets, risk_scores visibility rule).
5. docs/api.md: every route grouped by role — method, path, auth role, request schema, example response (generate from the zod schemas where possible), plus error format and the approval types list. This is the contract for the frontend.
6. npm "test:all": typecheck, lint, test:unit, test:rls, test:api (each step labelled; stops at first failure).
7. scripts/demo-check.ts (npm "demo:check") prints ✅/❌ for the storyline: Rahul exists with SQL & Docker claimed, GitHub/LeetCode/Codeforces not yet owner-verified, Orbitly ineligible with "7.4 < 7.5", >= 3 pending approvals, Kavach Analyst gender flag ≈ 0.54, SQL Bootcamp 60 -> 25, market scan shows Docker gap, risk model file present with AUC, fixtures present for hero handles, judge0 or local runner available, mail provider status.
8. reset:demo -> runs seed then demo:check.
9. Update README (setup, env, scripts, architecture diagram in text) and docs/progress.md.
```

---

## OVERNIGHT RUN — one prompt that builds Phases 5 → 18 unattended

**What it's for:** Lets Claude Code work through all remaining backend phases while you sleep. It builds each phase, tests it, commits it and logs progress, and never stops to ask questions. Anything that needs you (keys, dashboards, clicking OAuth) is built with a fallback and listed for the morning.

### Before you sleep (5 min)
1. **Plug in the laptop** and stop it sleeping: in a separate terminal run `caffeinate -dimsu` and leave it open. Keep the lid open.
2. **Commit current work:** `git add -A && git commit -m "pre-overnight"`.
3. **Allow commands without prompts.** Create `.claude/settings.json` in the repo:
   ```json
   {
     "permissions": {
       "allow": [
         "Edit", "Write", "Read",
         "Bash(npm:*)", "Bash(npx:*)", "Bash(node:*)", "Bash(tsx:*)",
         "Bash(python3:*)", "Bash(pip:*)", "Bash(psql:*)",
         "Bash(git add:*)", "Bash(git commit:*)", "Bash(git status:*)", "Bash(git diff:*)", "Bash(git log:*)",
         "Bash(ls:*)", "Bash(cat:*)", "Bash(mkdir:*)", "Bash(grep:*)", "Bash(curl:*)", "Bash(echo:*)"
       ],
       "deny": ["Bash(git push:*)", "Bash(rm -rf /*)", "Bash(sudo:*)"]
     }
   }
   ```
   If something still asks for permission overnight, the run will pause there. Check it in the morning and approve.
4. Copy this updated file to `docs/except_frontend.md`.
5. In Claude Code: `/clear`, set effort to **medium**, and paste the prompt below.

### Prompt
```
You are running UNATTENDED overnight — the human is asleep. Implement Phases 5 through 18 from /docs/except_frontend.md, strictly in order. Read CLAUDE.md and the "Project notes" section first.

Working rules:
1. Before each phase: re-read that phase's section in /docs/except_frontend.md and the relevant parts of /docs/plan.md. Its "Prompt" block is your spec.
2. After each phase: run `npm run typecheck`, `npm run lint`, the phase's tests, `npm run test:rls` and `npm run test:api`. Fix failures (max 3 attempts per failure). Then `git add -A && git commit -m "Phase N: <title>"`. NEVER git push. NEVER commit .env.local.
3. Append to docs/progress.md after every phase: phase, status (done / partial / blocked), what was built, decisions you made, deviations from the spec and why, test results, and MANUAL steps the human must do.
4. Never ask questions and never wait for input. Choose the most reasonable option, log it, continue.
5. Anything that needs a human (API keys, external dashboards, OAuth clicks, LeetCode/Codeforces bio codes, Kaggle download, Judge0 key, Resend key): build it with the documented fallback (fixtures, local-dev code runner, outbox mail, seeded market trends) and add it to the MANUAL list.
6. Database migrations: apply with `npx supabase db push --linked --yes` (if --yes is unsupported, pipe `yes |`). This is the demo database; re-running `npm run seed` is allowed. If a migration fails, fix it with a NEW migration — never edit applied ones.
7. Gemini free tier is ~15 requests/min: inject a fake LLM in unit tests; at most 5 live LLM calls per phase in integration tests; never call the LLM in loops over many rows.
8. If a phase is blocked after reasonable effort, mark it blocked with the exact error, and continue with later phases that don't depend on it.
9. Don't refactor completed phases beyond what a later phase needs. Backend only — the only UI you may touch is the /dev page.
10. If your context gets long, rely on docs/progress.md and `git log` to recover where you are.
11. When finished (or if you must stop), write docs/morning-report.md: a table of phases with status and test results, the ordered list of MANUAL steps (with exact commands / dashboard paths), known issues, and the output of `npm run demo:check` (if Phase 18 completed).
Start now with Phase 5.
```

### When you wake up
1. Open **`docs/morning-report.md`** and send me its summary plus the MANUAL list.
2. If the run stopped partway (a usage limit or a permission prompt), tell Claude Code: `Continue the overnight run from docs/progress.md — next unfinished phase.`
3. We'll then do the manual steps together:
   - **Phase 5:** QSR codes for LeetCode and Codeforces.
   - **Phase 10:** a Judge0 key.
   - **Phase 13:** the Kaggle dataset.
   - **Phase 16:** a Resend key (optional).
   - **Phase 4:** a GitHub link retest.
4. Run `npm run test:all` and `npm run demo:check`.
