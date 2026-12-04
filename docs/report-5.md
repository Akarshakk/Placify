# Report 5: Phase 15 + Phase 17 (overnight run)

Phase 15 (KPIs, heatmap, exports, NAAC/NIRF) and Phase 17 (recruiter search, resume generator) are built, tested and committed on `main`. **Nothing is pushed.** Phases 16 and 18 were not touched, and no frontend files were changed.

**Final checks:**
- typecheck ✅, lint ✅
- unit 107/107 (5 new)
- RLS ALL PASS
- test:api **294/294** (+49 checks), hero guard PASS
- `test:cleanup` leaves 0 `[TEST]` drives and 0 `qtest.*` accounts

## Commits

| Step | Commit | What |
|---|---|---|
| 15A | `13ab4b0` | Migration 0015 (`fn_kpis`, `fn_heatmap`), `GET /api/officer/kpis`, `GET /api/officer/heatmap` (+ AI summary), `GET /api/officer/mock/summary` |
| 15B | `1a84f92` | Excel + PDF exports, university roll-up export, pdfkit; test:api waits out other runs on the shared DB |
| 15C | `d1981c6` | NAAC/NIRF workbook: every offer → audit entry + hash; the 6 sheets are parsed back in tests |
| 17A | `aa67cd8` | Recruiter access grant/revoke, drives, search, profile views, shortlist proposals, requirements |
| 17B | `52d52f4` | Resume engine, `resume.pdf` / `resume.tex` / Open in Overleaf, PDF stored on apply |
| docs | `79adb02` | `docs/api.md` regenerated: 114 endpoints, 98 with real examples |

Each step also has a `progress: …` commit that adds one line to `docs/progress.md`.

## New routes

All JSON routes use the usual envelope. Downloads return the file; their errors are still JSON.

| Route | Who | Notes |
|---|---|---|
| `GET /api/officer/kpis?batch` | officer, college_admin, dept_coord | Covered in "KPI definitions" below. |
| `GET /api/officer/heatmap?batch&branch` | same | See "Heatmap" below. |
| `GET /api/officer/mock/summary?batch` | same | Average % per round, top weak topics, students needing help (latest attempt < 50%), and first vs latest attempt for retakers. |
| `GET /api/officer/export/{heatmap.xlsx, mock-report.xlsx, report.pdf}` | same | Audited (`report_exported`). |
| `GET /api/officer/export/{students.xlsx, at-risk.xlsx, naac.xlsx}` | officer, college_admin | `students.xlsx` has no gender, category or DOB. `at-risk.xlsx` holds approved flags only. |
| `GET /api/university/export/rollup.xlsx` | univ_admin | Aggregates only. |
| `POST /api/officer/recruiters/:id/access {drive_id, grant}` | officer, college_admin | The recruiter's company must run the drive. Audited. |
| `GET /api/recruiter/drives` | recruiter | Drives the college gave them access to, with the college name and applicant count. |
| `GET /api/recruiter/search?skills=sql,python&minConfidence&branch&batch&drive_id&limit` | recruiter | See "Recruiter search" below. |
| `GET /api/recruiter/students/:id` | recruiter | Verified skills with explanations and public evidence only. Logs `profile_views`, audited as `profile_viewed`, and shows on the student's privacy page. |
| `POST /api/recruiter/drives/:id/shortlist {student_ids, note}` | recruiter | Creates a `shortlist` approval by `recruiter:<id>`; nothing changes until an officer approves it (the Phase 9 executor then runs). Only applicants in `applied` whom the recruiter may see are included; the rest come back in `skipped`. |
| `POST /api/recruiter/drives/:id/requirements {text, role?}` | recruiter | One LLM extraction into a new `jds` row. The drive's own JD is not replaced; the officer decides. |
| `GET /api/students/me/resume.pdf` · `resume.tex` · `resume/overleaf` | student | Options: `?jd_id` (tailor to a JD), `?include_claimed=true`, `?include_contact=true`. The Overleaf route returns a page that auto-submits `encoded_snip` to `https://www.overleaf.com/docs`. |

### KPI definitions
- **Placement rate:** placed students out of the whole batch.
- **Verified skill coverage:** the average share of each student's target-role skills that are Verified.
- **Gap closure rate:** target-role skills Verified in the last 90 days, divided by those plus the target-role skills still not Verified.
- **Shortlist → offer:** shortlisted applications that reached an offer.
- **Median days to shortlist:** taken from `stage_history`.
- **Recruiter engagement:** profile views plus feedback over the last 30 days, per recruiter.

Each definition is returned with the numbers.

### Heatmap
- Rows are the 25 skills the college's JDs ask for most; each cell is the % of a branch's students with that skill Verified.
- `gaps` lists the cells with the biggest shortfall (JD demand minus % verified).
- `ai_summary` holds 3 insights and 2 interventions from one Gemini call, cached by a hash of the data.

### Recruiter search
- Uses the recruiter's RLS client, so it only sees students who consented to share with their company, at colleges that gave them drive access.
- With `drive_id`: only students eligible for that drive under its active rule.
- Sort order: requested skills Verified (at or above `minConfidence`), then mean confidence. Each result gets a `matchPct`, a `why` sentence and public evidence links; the response includes a `sortExplanation`.
- The query is `.strict()`, so a `gender` or `category` filter is a 400. Gender, category, DOB and email are never returned.

`POST /api/students/me/drives/:id/apply` now also stores a JD-tailored resume PDF at `evidence/<uid>/resumes/<application>.pdf`. It sets `applications.resume_url` to that storage path and adds `resume_url` to the response. This is the only change to an existing route, and it only adds a field.

## Decisions worth knowing
- **KPI function signature.** The KPIs are a function, `fn_kpis(p_role_skills jsonb)`, not a view, because target-role skills live in `data/roles.json`. The route passes them in. It is SECURITY INVOKER, so dept_coord sees only their department.
- **Where heatmap demand comes from.** It uses the college's own JDs, not market trends. SQL isn't in the market top 30, but it is the most-demanded skill in the JDs (86.7%). CSE-2027 is 51.9% verified, which is the "SQL low for CSE-2027" check.
- **Exports are one dynamic route.** `/api/officer/export/[file]` serves the spec's six paths. The teammate's `/api/officer/reports` and `/api/officer/reports/export/[kind]` are unchanged and still tested.
- **NAAC workbook.**
  - I reused the teammate's `naacWorkbook`, which already had all 6 sheets, and added one thing to it.
  - Seeded offers have no row-level audit entry. They now link to the college's `SEED` audit entry, labelled "seed import (bulk entry)" in a new "Audit source" column.
  - Real offers link to their own latest entry. The test matches the hash against `audit_log`.
- **Resume privacy defaults.**
  - Verified skills only by default; claimed skills appear only with `?include_claimed=true`, as "Also learning (not yet verified)".
  - No email unless `?include_contact=true`.
  - Profile links only for sources with consent on.
  - The PDF stored on apply uses these defaults, so the stored copy has no email.

## Incident: another test:api run on the shared demo DB
- **What happened.** Tonight a second test:api run, from another machine (judging by the qtest tags), ran against the same Supabase project every few minutes. The two runs share `apitest@sie.demo`, so they broke each other: random failures, and a hero-guard diff caused by the other run's leftovers.
- **Rahul was never harmed.** His state is identical to the seed.
- **Fix 1, preflight wait.** test:api now waits (up to 15 min, `TEST_WAIT_SEC`) while another run looks active: tester activity in the last 2 minutes, `[TEST]` drives, or `qtest.*` accounts. That's what made the later runs clean.
- **Fix 2, the tester reset.**
  - Overlapping teardowns can leave the tester holding the hero's GitHub repos: Phase 6 borrows the hero's handle, and one run's snapshot can capture the other run's temporary state.
  - Then every later run "restores" that state. This happened tonight.
  - `test:cleanup` and test:api's preflight now detect it and rebuild the tester's sources, evidence and skills exactly as the seed made them (the seed is deterministic; `generate` is now exported).
  - The tester is back to its seeded state: 1 repo, 1 cert, 2 verified skills.
- **Two checks no longer assume nobody else uses the demo.** The overview counts are compared with the live DB, because a UI sign-up adds a student. The Docker alert check also accepts an alert from earlier in the week, because alerts are deduplicated for 7 days.

## Demo state (checked after the final `test:cleanup`)
Rahul is ineligible for Orbitly ("CGPA 7.4 < 7.5 (rule v2)"), with no appeal and 4 decisions. SQL is verified and Docker is claimed. There are no `[TEST]` drives, no `qtest.*` accounts and no stored test resumes.

## Rough timings (local dev server against the hosted DB)
| Route | Time |
|---|---|
| kpis | ~1.7 s |
| heatmap | ~2–3 s on the first call (with the AI summary); later calls reuse the cached summary |
| mock summary | ~0.9 s |
| exports | 0.7–2.3 s (naac.xlsx ~2 s, ~260 KB) |
| report.pdf | ~1.5 s |
| resume.pdf | ~1.5 s |
| recruiter search | ~2.2 s |

## MANUAL
1. **Push:** `git push origin main`. I didn't push, as asked.
2. **Teammate's test runs:** ask your teammate to pull before running test:api again. Their copy doesn't have the preflight wait, so a run started from it can still collide with yours.
3. **A real sign-up in the demo DB:** a team member's own sign-up from UI testing is in SIE batch 2028. It shows up in `students.xlsx` for batch 2028. Delete it before a public demo if you don't want it there.
4. **Overleaf:** open `/api/students/me/resume/overleaf` once in a browser while signed in as a student to check the hand-off. The test only checks the form; nothing calls Overleaf.
5. **PDF fonts:** they are the built-in Helvetica, so names in non-Latin scripts won't render (marked with `ponytail:` in `src/lib/resume.ts`). Embed a Noto TTF if that matters for a pilot.
6. Items still open from report 4: Kaggle CSV, Adzuna keys, `SUPABASE_DB_URL`, `RESEND_API_KEY` + `MAIL_FROM`, the Auth redirect allow-list, and retraining the risk model at pilot.
