# Placify — Agentic Placement Intelligence Platform

Placify turns student evidence (GitHub, LeetCode, certificates, assessments) into verified skill profiles and runs explainable, human-approved, fairness-checked placement workflows for college T&P cells.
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

## Auth & OAuth (Supabase dashboard settings)
Sessions: `src/proxy.ts` refreshes the Supabase cookie session on every request; role checks happen in route
handlers (`getAuthContext`/`requireRole`). API routes also accept `Authorization: Bearer <access_token>`.
Roles come from `app_metadata` (set server-side by the seed/admin API) and must match the `profiles` row.

Set these once in the Supabase dashboard (project `Quasar 5.0`):
1. **Authentication → URL Configuration**
   - Site URL: `http://localhost:3000` (your deployed URL in production)
   - Redirect URLs: `http://localhost:3000/auth/callback` (add the production `…/auth/callback` too)
2. **Authentication → Sign In / Providers → "Allow manual linking"**: ON (needed for `linkIdentity`/unlink).
3. **GitHub provider**: ON. Create a GitHub OAuth App (GitHub → Settings → Developer settings → OAuth Apps):
   - Homepage URL: `http://localhost:3000`
   - Authorization callback URL: `https://<project-ref>.supabase.co/auth/v1/callback`
   - Paste its Client ID / Secret into the Supabase GitHub provider. The app requests only `read:user`
     (no `repo` scope); public repos are read server-side with `GITHUB_TOKEN`.
4. **LinkedIn (OIDC) provider**: ON. Create an app at linkedin.com/developers, add the product
   "Sign In with LinkedIn using OpenID Connect", set the redirect URL to
   `https://<project-ref>.supabase.co/auth/v1/callback`, paste Client ID / Secret. Scopes: `openid profile email`.

Try it: `npm run dev` → http://localhost:3000/dev (dev-only page) → log in as a demo user
(`docs/demo-logins.md`, password = `DEMO_PASSWORD`) → **Link GitHub** → you return to `/dev` via
`/auth/callback`, which syncs the identity into `sources` (owner-verified).
API smoke test (starts `next dev` if needed): `npm run test:api`.
