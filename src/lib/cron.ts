import { timingSafeEqual } from "node:crypto";
import { AppError } from "@/lib/api";
import { env } from "@/lib/env";

/**
 * Cron routes: 503 if CRON_SECRET isn't configured, 401 unless the secret matches. Accepts Vercel Cron's
 * `Authorization: Bearer <CRON_SECRET>` or the `x-cron-secret` header (manual runs).
 */
export function requireCron(req: Request) {
  if (!env.CRON_SECRET) throw new AppError(503, "CRON_SECRET is not configured");
  const bearer = req.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  const given = Buffer.from(req.headers.get("x-cron-secret") ?? bearer ?? "");
  const want = Buffer.from(env.CRON_SECRET);
  if (given.length !== want.length || !timingSafeEqual(given, want)) throw new AppError(401, "Bad cron secret");
}
