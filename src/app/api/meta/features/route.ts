import { ok, withHandler } from "@/lib/api";
import { env, integrations } from "@/lib/env";

/** Public: which optional integrations are live, so the UI can label fallbacks. No secrets. */
export const GET = withHandler(async () => ok({
  codeRunner: integrations.judge0 ? "judge0" : process.env.NODE_ENV === "production" ? "none" : "local-dev",
  mail: integrations.resend ? "resend" : integrations.smtp ? "smtp" : "outbox",
  liveJobs: integrations.adzuna,
  demoFreeze: env.DEMO_FREEZE === "1",
}));
