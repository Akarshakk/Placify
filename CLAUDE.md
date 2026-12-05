# Placify

Agentic Placement Intelligence Platform for college Training & Placement cells: turns student evidence into verified skill profiles and runs explainable, human-approved, fairness-checked placement workflows.
Multi-tenant (tenant = college), with a hash-chained audit trail.

## Source of truth
- `docs/info&research.md` — problem, requirements, regulatory hooks
- `docs/plan.md` — features, data model (§5), logic specs (§6)
- `docs/except_frontend.md` — phased backend build prompts. **Read the relevant phase before any task.**

## Stack facts
- Next.js 16.5 App Router. `cookies()`/`headers()` are async. Cache Components is on: **no `export const dynamic`** in routes (handlers are dynamic by default).
- TypeScript strict, import alias `@/*` → `src/*`.
- zod 4: use `z.toJSONSchema`, `z.prettifyError`, `z.url()` (no zod-to-json-schema).
- Supabase Postgres with RLS: `college_id` on every tenant table. `createUserClient()` (RLS, logged-in user) vs `createAdminClient()` (service role, bypasses RLS, server-only).
- Gemini via `src/lib/llm.ts` only (`generateJSON`, `generateJSONWithMeta`, `generateText`); default `GEMINI_MODEL=gemini-3.5-flash-lite`. Responses are cached in `llm_cache` (fail-soft).
- `xlsx` is installed from the SheetJS CDN tarball (the npm build is vulnerable); don't reinstall it from npm.
- Env is validated in `src/lib/env.ts`; values starting with `your-` count as unset.

## Rules
- Backend only for now: API routes, DB, scripts, agents. No UI pages.
- Business logic in `src/lib/engines/` (pure functions, no HTTP/Next imports).
- AI agents in `src/lib/agents/`; external data connectors in `src/lib/connectors/`.
- Route handlers stay thin: `withHandler`, `parseBody`, `getAuthContext`/`requireRole`, `ok`/`fail` from `src/lib/api.ts`.
- Every AI action that affects candidacy writes a proposal to `approvals`; a human decides.
- Every state change is written to `audit_log`.
- Never commit `.env.local` or secrets.
- Before finishing any task: `npm run typecheck && npm run lint`.

## Commands
| Command | What it does |
|---|---|
| `npm run dev` | Dev server; health check at `/api/health` |
| `npm run typecheck` | `next typegen && tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm run db:push` | Apply `supabase/migrations` to the linked project |
| `npm run db:types` | Generate `src/types/database.ts` (added in Phase 1) |
| `npm run test:rls` | Cross-tenant leak + audit-chain tests (added in Phase 1) |
| `npm run seed` | Seed demo data (Phase 3) |
| `npm run reset:demo` | Reset and reseed demo state (added in Phase 3) |
| `npm run smoke:llm` | One Gemini call via `generateJSON`; prints result, latency, cache hit |
