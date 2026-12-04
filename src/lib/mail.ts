// sendMail: Resend when RESEND_API_KEY + MAIL_FROM are set, else provider 'outbox' (recorded only, console.info).
// Every mail is recorded in public.outbox either way. Phase 16 adds templates, .ics and bulk sends on top.
import { env, integrations } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";

export type Mail = { to: string; subject: string; html: string; collegeId: string | null };

export async function sendMail(m: Mail): Promise<{ id: string; provider: "resend" | "outbox"; status: "queued" | "sent" | "failed" }> {
  const db = createAdminClient();
  const provider = integrations.resend ? "resend" : "outbox";
  const { data: row, error } = await db.from("outbox").insert({ college_id: m.collegeId, to_email: m.to, subject: m.subject, html: m.html, provider })
    .select("id").single();
  if (error) throw new Error(`outbox: ${error.message}`);
  if (provider === "outbox") {
    console.info(`[mail:outbox] to=${m.to} subject="${m.subject}" (no RESEND_API_KEY; recorded in outbox ${row.id})`);
    return { id: row.id, provider, status: "queued" };
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST", signal: AbortSignal.timeout(10_000),
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ from: env.MAIL_FROM, to: [m.to], subject: m.subject, html: m.html }),
  }).catch((e: Error) => e);
  const body = res instanceof Response ? await res.json().catch(() => ({})) : {};
  const sent = res instanceof Response && res.ok;
  await db.from("outbox").update(sent ? { status: "sent", provider_id: body.id ?? null, sent_at: new Date().toISOString() }
    : { status: "failed", error: res instanceof Response ? `HTTP ${res.status}: ${JSON.stringify(body).slice(0, 300)}` : res.message }).eq("id", row.id);
  return { id: row.id, provider, status: sent ? "sent" : "failed" };
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** A plain one-button email body. */
export const linkMail = (lines: string[], cta: string, link: string) =>
  `${lines.map((l) => `<p>${esc(l)}</p>`).join("")}<p><a href="${esc(link)}">${esc(cta)}</a></p><p style="color:#666">If you didn't expect this, ignore it.</p>`;
