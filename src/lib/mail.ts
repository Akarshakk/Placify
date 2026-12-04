// sendMail: Resend when RESEND_API_KEY + MAIL_FROM are set, else SMTP (e.g. Gmail + App Password) when SMTP_USER + SMTP_PASS
// are set, else provider 'outbox' (recorded only, console.info).
// Every mail is recorded in public.outbox either way. Phase 16 adds templates, .ics and bulk sends on top.
import nodemailer, { type Transporter } from "nodemailer";
import { env, integrations } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";

export type Mail = { to: string; subject: string; html: string; collegeId: string | null };

export type MailProvider = "resend" | "smtp" | "outbox";

let smtp: Transporter | null = null;
const smtpTransport = () =>
  (smtp ??= nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_PORT === 465,
    auth: { user: env.SMTP_USER!, pass: env.SMTP_PASS!.replace(/\s+/g, "") }, // Google shows app passwords in groups of four
  }));

export async function sendMail(m: Mail): Promise<{ id: string; provider: MailProvider; status: "queued" | "sent" | "failed" }> {
  const db = createAdminClient();
  const provider: MailProvider = integrations.resend ? "resend" : integrations.smtp ? "smtp" : "outbox";
  const { data: row, error } = await db.from("outbox").insert({ college_id: m.collegeId, to_email: m.to, subject: m.subject, html: m.html, provider })
    .select("id").single();
  if (error) throw new Error(`outbox: ${error.message}`);
  if (provider === "outbox") {
    console.info(`[mail:outbox] to=${m.to} subject="${m.subject}" (no RESEND_API_KEY; recorded in outbox ${row.id})`);
    return { id: row.id, provider, status: "queued" };
  }
  if (provider === "smtp") {
    try {
      const info = await smtpTransport().sendMail({ from: env.MAIL_FROM ?? `CampusSync <${env.SMTP_USER}>`, to: m.to, subject: m.subject, html: m.html });
      await db.from("outbox").update({ status: "sent", provider_id: info.messageId ?? null, sent_at: new Date().toISOString() }).eq("id", row.id);
      return { id: row.id, provider, status: "sent" };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error(`[mail:smtp] send failed: ${msg}`);
      await db.from("outbox").update({ status: "failed", error: msg.slice(0, 500) }).eq("id", row.id);
      return { id: row.id, provider, status: "failed" };
    }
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
