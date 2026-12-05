// sendMail: Resend when RESEND_API_KEY + MAIL_FROM are set, else SMTP (e.g. Gmail + App Password) when SMTP_USER + SMTP_PASS
// are set, else provider 'outbox' (recorded only, console.info).
// Every mail is recorded in public.outbox either way, and audited (no address or body in the audit payload).
// Addresses on reserved demo domains (.demo/.invalid/.test/.example/example.*) are recorded as 'skipped', never delivered.
import nodemailer, { type Transporter } from "nodemailer";
import { env, integrations } from "@/lib/env";
import { audit } from "@/lib/audit";
import { createAdminClient } from "@/lib/supabase/admin";

export type Attachment = { filename: string; content_type: string; content: string };
export type Mail = { to: string; subject: string; html: string; collegeId: string | null; ics?: string; template?: string };
export type MailStatus = "queued" | "sent" | "failed" | "skipped";

export const undeliverable = (to: string) => /\.(demo|invalid|test|example|localhost)$|@example\.(com|org|net)$/i.test(to.trim());

export type MailProvider = "resend" | "smtp" | "outbox";

let smtp: Transporter | null = null;
const smtpTransport = () =>
  (smtp ??= nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_PORT === 465,
    auth: { user: env.SMTP_USER!, pass: env.SMTP_PASS!.replace(/\s+/g, "") }, // Google shows app passwords in groups of four
  }));

export async function sendMail(m: Mail): Promise<{ id: string; provider: MailProvider; status: MailStatus }> {
  const db = createAdminClient();
  const skip = undeliverable(m.to);
  const provider: MailProvider = skip ? "outbox" : integrations.resend ? "resend" : integrations.smtp ? "smtp" : "outbox";
  const attachments: Attachment[] | null = m.ics ? [{ filename: "invite.ics", content_type: "text/calendar; method=PUBLISH; charset=utf-8", content: m.ics }] : null;
  const { data: row, error } = await db.from("outbox").insert({ college_id: m.collegeId, to_email: m.to, subject: m.subject, html: m.html, provider,
    attachments, template: m.template ?? null, status: skip ? "skipped" : "queued" }).select("id").single();
  if (error) throw new Error(`outbox: ${error.message}`);
  const status: MailStatus = skip || provider === "outbox" ? (skip ? "skipped" : "queued") : await deliver(row.id, { ...m, attachments }, provider);
  if (provider === "outbox") console.info(`[mail:outbox] ${skip ? "demo address, not delivered" : "no mail provider"}; recorded in outbox ${row.id} (${m.template ?? "mail"})`);
  await audit({ collegeId: m.collegeId, actorId: null, actorType: "system", action: "mail_sent", entity: "outbox", entityId: row.id,
    payload: { template: m.template ?? null, provider, status, ics: !!m.ics } });
  return { id: row.id, provider, status };
}

/** Send one recorded outbox row through Resend/SMTP and update its status. Also used by the outbox flush cron. */
export async function deliver(id: string, m: { to: string; subject: string; html: string; attachments?: Attachment[] | null }, provider: Exclude<MailProvider, "outbox">): Promise<MailStatus> {
  const db = createAdminClient();
  const files = m.attachments ?? [];
  try {
    let providerId: string | null = null;
    if (provider === "smtp") {
      const info = await smtpTransport().sendMail({ from: env.MAIL_FROM ?? `CampusSync <${env.SMTP_USER}>`, to: m.to, subject: m.subject, html: m.html,
        attachments: files.map((f) => ({ filename: f.filename, content: f.content, contentType: f.content_type })) });
      providerId = info.messageId ?? null;
    } else {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST", signal: AbortSignal.timeout(10_000),
        headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
        body: JSON.stringify({ from: env.MAIL_FROM, to: [m.to], subject: m.subject, html: m.html,
          ...(files.length ? { attachments: files.map((f) => ({ filename: f.filename, content: Buffer.from(f.content).toString("base64"), content_type: f.content_type })) } : {}) }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${JSON.stringify(body).slice(0, 300)}`);
      providerId = body.id ?? null;
    }
    await db.from("outbox").update({ status: "sent", provider, provider_id: providerId, sent_at: new Date().toISOString(), error: null }).eq("id", id);
    return "sent";
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error(`[mail:${provider}] send failed: ${msg}`);
    await db.from("outbox").update({ status: "failed", provider, error: msg.slice(0, 500) }).eq("id", id);
    return "failed";
  }
}

/** Fill {{placeholders}} (HTML-escaped; unknown ones become empty). */
export const fill = (tpl: string, vars: Record<string, string | number | null | undefined>, html = true) =>
  tpl.replace(/\{\{(\w+)\}\}/g, (_, k: string) => { const v = String(vars[k] ?? ""); return html ? esc(v) : v; });

/** Send a stored template: the college's own by name (or id), else the built-in default. */
export async function sendTemplate(name: string, to: string, collegeId: string | null, vars: Record<string, string | number | null | undefined>, extra: { ics?: string; templateId?: string } = {}) {
  const db = createAdminClient();
  const q = db.from("email_templates").select("id, college_id, name, subject, html");
  const { data } = extra.templateId ? await q.eq("id", extra.templateId) : await q.eq("name", name);
  const t = (data ?? []).filter((r) => !r.college_id || r.college_id === collegeId).sort((a, b) => (b.college_id ? 1 : 0) - (a.college_id ? 1 : 0))[0];
  if (!t) throw new Error(`email template ${extra.templateId ?? name} not found`);
  return sendMail({ to, collegeId, subject: fill(t.subject, vars, false), html: fill(t.html, vars), ics: extra.ics, template: t.name });
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** A plain one-button email body. */
export const linkMail = (lines: string[], cta: string, link: string) =>
  `${lines.map((l) => `<p>${esc(l)}</p>`).join("")}<p><a href="${esc(link)}">${esc(cta)}</a></p><p style="color:#666">If you didn't expect this, ignore it.</p>`;
