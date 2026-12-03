# src/lib/supabase
Supabase clients. `server.ts` → `createUserClient()` acts as the logged-in user (RLS applies). `admin.ts` → `createAdminClient()` uses the service role and bypasses RLS — server-only.
