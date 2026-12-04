# Phases 11–14: state before the build (2026-12-04)

Checked: `git log` (no "Phase 11–14" commits), `npx supabase migration list --linked` (0001–0011 applied, nothing newer), the routes and engines each phase's Prompt block asks for.

| Item | State | File / route | Note |
|---|---|---|---|
| **Phase 11 — learning path** | | | |
| `learning_paths`, `path_tasks` tables + RLS | ✅ | 0002_tables.sql, 0004_rls.sql | Students read their own; writes are service-role only |
| `data/skill-prereqs.json` | ❌ | — | |
| `data/project-briefs.json` (incl. docker → `Dockerfile`) | ❌ | — | |
| `src/lib/engines/learning-path.ts` | ❌ | — | |
| `GET /api/students/me/path`, `POST …/path/regenerate`, `POST …/path/tasks/:id/complete` | ❌ | — | |
| `GET /api/officer/paths/summary` | ❌ | — | |
| Seeded paths | ⚠️ | scripts/seed.ts `addPath` | Old graph shape (`[from,to]` edges); Rahul has a Docker node, but the project task isn't tied to a brief |
| **Phase 12 — risk model** | | | |
| `risk_scores` table | ✅ | 0002_tables.sql | |
| RLS: student reads own only when `notified_at` is not null | ❌ | 0004_rls.sql | Students currently read their own rows unconditionally (`own_select`) |
| `ml/training_data.csv` | ✅ | ml/ (written by the seed) | 900 synthetic past students |
| `scripts/train-risk.ts`, `ml/risk_model.json`, `ml/train_risk.py` | ❌ | — | |
| `src/lib/engines/risk.ts` | ❌ | — | |
| `POST /api/officer/risk/run`, `GET /api/officer/risk`, `GET /api/officer/risk/model`, `POST /api/officer/students/:id/mentor` | ❌ | — | |
| `risk_flag` executor | ❌ | src/lib/executors.ts | Typed `null` placeholder |
| **Phase 13 — market** | | | |
| `market_trends`, `workshops` tables | ✅ | 0002_tables.sql | No unique key on (skill, month, source) yet |
| Seed trends (12 months × 40 skills) + SQL Bootcamp 60 → 25 | ✅ | scripts/seed.ts | |
| `scripts/import-jobs-csv.ts` (`import:jobs`) | ❌ | — | No Kaggle CSV yet (MANUAL) |
| `src/lib/connectors/adzuna.ts` + `POST /api/officer/market/refresh` | ❌ | — | No ADZUNA keys in env |
| `src/lib/engines/market.ts` | ❌ | — | |
| `POST /api/officer/market/scan`, `POST/GET /api/officer/workshops` | ❌ | — | |
| **Phase 14 — fairness** | | | |
| Seeded "Kavach Fintech – Analyst" drive | ⚠️ | scripts/seed.ts | Gender impact ratio ≈ 0.67; spec needs ≈ 0.54 |
| `src/lib/engines/fairness.ts` | ❌ | src/lib/fairness.ts | Stub returning null |
| `GET /api/officer/fairness`, `/fairness/summary`, `GET /api/university/fairness` | ❌ | — | |
| `fairness_review` executor + hook after shortlist/offer | ⚠️ | src/lib/agents/shortlist.ts | Hook called after shortlist (stub); not after offers |
