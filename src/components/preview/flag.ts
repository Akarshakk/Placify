// Preview mode: the UI runs on in-browser sample data instead of the API (no Supabase needed).
// Only on when the dev server is started with NEXT_PUBLIC_PREVIEW=1; inlined at build time, so it's off in real builds.
export const PREVIEW = process.env.NEXT_PUBLIC_PREVIEW === "1";
