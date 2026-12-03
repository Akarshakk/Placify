# src/app/api
All REST API route handlers (`route.ts` files). Keep handlers thin: parse with `parseBody`, check auth with `getAuthContext`/`requireRole`, call engines/agents, return `ok`/`fail` from `@/lib/api`.
