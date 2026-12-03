# Quasar 5.0 — Backend Build Prompts (everything except frontend)

How to use this file:
- Run prompts **in order**, one phase at a time, in Antigravity / Gemini.
- Before Phase 0, copy `info&research.md` and `plan.md` into the repo's `/docs` folder — every prompt tells the agent to read them.
- After each phase: do the **Manual steps**, check the **Done when** list, then share the output/errors before moving to the next phase.

## Phase roadmap
| Phase | What it builds | Status |
|---|---|---|
| 0 | Project setup, folder structure, shared libs (Supabase, LLM, API helpers) | prompt ready |
| 1 | Database schema, RLS tenant isolation, hash-chained audit log, leak tests | prompt ready |
| 2 | Static data: skill taxonomy, roles, curated resources, question banks | prompt ready |
| 3 | Seed script: 2 colleges, 300 students, 900 past students, companies, drives, demo logins | prompt ready |
| 4 | Auth & roles API layer (GitHub/LinkedIn OAuth, role guards) | next |
| 5 | Evidence ingestion connectors (GitHub, LeetCode, Codeforces, Credly, Coursera, LinkedIn, resume) | — |
| 6 | Skill extraction + verification engine (Claimed/Verified/Expired) | — |
| 7 | JD extraction, gap analysis, target companies, explainable matching | — |
| 8 | Eligibility engine (versioned rules, reasons, appeals) | — |
| 9 | Drives, applications, offers, approvals queue | — |
| 10 | Mock Drive (aptitude, Judge0 machine test, AI interview, report) | — |
| 11 | Learning path generator + proof tasks | — |
| 12 | Predictive placement agent (logistic regression) | — |
| 13 | Industry skill-gap agent + workshops | — |
| 14 | Fairness check (four-fifths) | — |
| 15 | Reports: KPIs, heatmap, Excel, NAAC/NIRF export | — |
| 16 | Communications: bulk mail, smart invite link, slot allocation, calendar, parse-reply | — |
| 17 | Recruiter search, access control, consent sharing, resume + Overleaf | — |
| 18 | Multi-tenant hardening, API docs, demo reset | — |

---

## Phase 0 — Project setup & shared libraries

**What it's for:** Creates the Next.js + TypeScript project that will hold all backend API routes (frontend gets added later in the same repo), installs every library we need, and builds the shared helpers every later phase uses: Supabase clients, a Gemini wrapper that returns validated JSON and caches responses (so the demo never waits on the LLM twice), and standard API helpers for auth, validation and errors.

### Prompt
```
You are building the backend of "Quasar", an Agentic Placement Intelligence Platform for college Training & Placement cells. Read /docs/info&research.md and /docs/plan.md fully before writing code — they are the source of truth. We are building BACKEND ONLY right now (API routes, DB, scripts, agents). Do not build any UI pages beyond what Next.js generates by default.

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
- Write a root README.md: what Quasar is (2 lines), folder map, how to set env, how to run.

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

Output: the migration files, the test file, and exact commands to apply and test.
```

### Manual steps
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

## Phase 3 — Seed data (synthetic college + demo logins)

**What it's for:** Every dashboard, the risk model, the fairness check and the NAAC export need data that doesn't exist yet. This builds a deterministic seed script that creates a realistic demo college (plus a second college to prove data isolation), 300 current students with skills/evidence/mock attempts, 900 past students with placement outcomes (training data for the risk model and history for NAAC/NIRF), 30 companies, drives in every stage, a deliberately biased drive for the fairness demo, and ready-to-use demo logins. Also a reset script so you can restore a clean demo state in one command.

### Prompt
```
Read /docs/plan.md section 7 (seed data) and 10 (demo script). Phases 0–2 are done; skills and questions are loaded.

TASK: Build scripts/seed.ts (npm "seed") and scripts/reset-demo.ts (npm "reset:demo"). Use the Supabase admin client (service role). Use @faker-js/faker with locale en_IN and a FIXED seed (faker.seed(2026)) so runs are reproducible. Batch inserts (500 rows per call). Log progress per step. All names of institutions/companies are fictional demo data.

1. Clean step: delete all seeded rows (in FK-safe order) except skills/questions/market_trends global data. Note: audit_log cannot be deleted by design — instead, seed into fresh colleges each run is NOT acceptable; so: implement reset by truncating audit_log as superuser via a SQL function admin_reset_demo() (SECURITY DEFINER, owner postgres) that temporarily disables the audit triggers, truncates tenant tables + audit_log, re-enables triggers. Create it as migration 0006_reset.sql (0005 is question_secrets). It must be callable only by service role.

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
3. `npm run db:push` (for 0006_reset.sql) then `npm run seed`.
4. Spot-check in Supabase Table Editor: students (~340), student_skills, drives, approvals; log in test via Supabase Auth → Users shows demo emails.
5. Confirm `ml/training_data.csv` exists (~900 rows).

### Done when
- Seed summary prints with no errors; `docs/demo-logins.md` exists; `npm run reset:demo` works twice in a row.

---
*Phases 4–18 will be appended here as we go.*
