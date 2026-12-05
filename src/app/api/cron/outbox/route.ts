import { ok, withHandler } from "@/lib/api";
import { requireCron } from "@/lib/cron";
import { flushOutbox } from "@/lib/mail";

/**
 * Deliver queued outbox mail (oldest 50 per run, 20/min per college) through Resend/SMTP. Only 'queued' rows are touched,
 * so re-runs never resend. Without a provider it reports them as deferred. Auth: Bearer $CRON_SECRET or x-cron-secret.
 */
export const POST = withHandler(async (req: Request) => {
  requireCron(req);
  return ok(await flushOutbox());
});

/** Vercel Cron calls GET. */
export const GET = POST;
