# Quasar — Agentic Placement Intelligence Platform

Quasar turns student evidence (GitHub, LeetCode, certificates, assessments) into verified skill profiles and runs explainable, human-approved, fairness-checked placement workflows for college T&P cells.
Multi-tenant (one college = one tenant, isolated with Postgres RLS), with a hash-chained audit trail. See `docs/` for the full spec.

## Folder map
| Path | Purpose |
|---|---|
| `src/app/api/` | REST API route handlers (`route.ts`) |
| `src/lib/` | Shared server code: `env.ts`, `api.ts`, `llm.ts` |
| `src/lib/supabase/` | Supabase clients (user/RLS and admin/service-role) |
| `src/lib/engines/` | Pure business logic: verification, eligibility, matching, fairness, risk |
| `src/lib/agents/` | AI agents: profiler, gap-scan, risk, scheduler, interview |
| `src/lib/connectors/` | External connectors: GitHub, LeetCode, Codeforces, Credly, Coursera, LinkedIn, resume |
| `src/types/` | Shared TypeScript types |
| `supabase/migrations/` | SQL migrations |
| `supabase/tests/` | SQL test scripts |
| `scripts/` | Seed / reset / validation scripts (tsx) |
| `data/` | Static JSON: taxonomy, roles, resources, question banks |
| `ml/` | Python risk-model notebook/scripts |
| `docs/` | `info&research.md`, `plan.md`, build prompts |

## Environment
```bash
cp .env.example .env.local
```
Required: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `GITHUB_TOKEN`.
Optional (features degrade when missing): GitHub OAuth, Judge0, Resend, Adzuna, `HERO_*`. `src/lib/env.ts` validates at startup and lists anything missing.

## Run
```bash
npm install
npm run dev            # http://localhost:3000/api/health
npm run typecheck
npm run lint
npx supabase login && npx supabase link --project-ref <ref>
npm run db:push        # apply migrations
npm run seed           # seed demo data (Phase 3)
```
