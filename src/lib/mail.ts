// sendMail: Resend when RESEND_API_KEY + MAIL_FROM are set, else SMTP (e.g. Gmail + App Password) when SMTP_USER + SMTP_PASS
// are set, else provider 'outbox' (recorded only, console.info).
// Every mail is recorded in public.outbox either way, and audited (no address or body in the audit payload).
// Addresses on reserved demo domains (.demo/.invalid/.test/.example/example.*) are recorded as 'skipped', never delivered.
import nodemailer, { type Transporter } from "nodemailer";
import { env, integrations } from "@/lib/env";
import { audit } from "@/lib/audit";
import { esc, fill, undeliverable } from "@/lib/engines/mail-text";
import { createAdminClient } from "@/lib/supabase/admin";

export type Attachment = { filename: string; content_type: string; content: string };
export type Mail = { to: string; subject: string; html: string; collegeId: string | null; ics?: string; template?: string };
export type MailStatus = "queued" | "sent" | "failed" | "skipped";
export { fill, undeliverable };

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


type Vars = Record<string, string | number | null | undefined>;

/** A stored template: the college's own by name (or id), else the built-in default. */
async function template(name: string, collegeId: string | null, templateId?: string) {
  const q = createAdminClient().from("email_templates").select("id, college_id, name, subject, html");
  const { data } = templateId ? await q.eq("id", templateId) : await q.eq("name", name);
  const t = (data ?? []).filter((r) => !r.college_id || r.college_id === collegeId).sort((a, b) => (b.college_id ? 1 : 0) - (a.college_id ? 1 : 0))[0];
  if (!t) throw new Error(`email template ${templateId ?? name} not found`);
  return t;
}

/** Send one templated mail now (invites, slot confirmations). */
export async function sendTemplate(name: string, to: string, collegeId: string | null, vars: Vars, extra: { ics?: string; templateId?: string } = {}) {
  const t = await template(name, collegeId, extra.templateId);
  return sendMail({ to, collegeId, subject: fill(t.subject, vars, false), html: fill(t.html, vars), ics: extra.ics, template: t.name });
}

/**
 * Notification mail in bulk: one outbox insert (queued, or 'skipped' for demo domains) and ONE audit row, inside the request;
 * delivery runs after the response (next/server after(); inline outside a request). Delivery is rate-limited to
 * 20/min per college; anything over stays queued for the outbox flush cron.
 */
export async function queueTemplated(name: string, collegeId: string, recipients: { to: string; vars: Vars }[]) {
  if (!recipients.length) return { queued: 0, skipped: 0 };
  const t = await template(name, collegeId);
  const provider: MailProvider = integrations.resend ? "resend" : integrations.smtp ? "smtp" : "outbox";
  const rows = recipients.map((r) => ({ college_id: collegeId, to_email: r.to, subject: fill(t.subject, r.vars, false), html: fill(t.html, r.vars), template: t.name,
    provider: undeliverable(r.to) ? "outbox" : provider, status: undeliverable(r.to) ? "skipped" : "queued" }));
  const { data, error } = await createAdminClient().from("outbox").insert(rows).select("id, status");
  if (error) throw new Error(`outbox: ${error.message}`);
  const queued = data.filter((r) => r.status === "queued").map((r) => r.id as string);
  await audit({ collegeId, actorId: null, actorType: "system", action: "mail_queued", entity: "outbox", entityId: null,
    payload: { template: t.name, queued: queued.length, skipped: data.length - queued.length, outbox_ids: data.map((r) => r.id) } });
  if (queued.length && provider !== "outbox") {
    const run = () => flushOutbox(queued).catch((e) => console.error("[mail] delivery failed", e));
    try {
      const { after } = await import("next/server");
      after(run);
    } catch {
      await run(); // not inside a request (scripts, tests)
    }
  }
  return { queued: queued.length, skipped: data.length - queued.length };
}

/** Deliver queued outbox rows (the given ids, else the oldest 50), 20/min per college. Used after notifications and by the cron. */
export async function flushOutbox(ids?: string[]) {
  const provider = integrations.resend ? "resend" : integrations.smtp ? "smtp" : null;
  const db = createAdminClient();
  let q = db.from("outbox").select("id, college_id, to_email, subject, html, attachments").eq("status", "queued").order("created_at").limit(50);
  if (ids) q = q.in("id", ids);
  const { data, error } = await q;
  if (error) throw new Error(`outbox: ${error.message}`);
  const out = { sent: 0, failed: 0, skipped: 0, deferred: 0, provider };
  if (!provider) return { ...out, deferred: data.length };
  for (const r of data) {
    if (undeliverable(r.to_email as string)) {
      await db.from("outbox").update({ status: "skipped" }).eq("id", r.id).eq("status", "queued");
      out.skipped++;
      continue;
    }
    const { data: n } = await db.rpc("hit_rate_limit", { p_key: `mail:${r.college_id ?? "none"}`, p_window_sec: 60 });
    if ((n as number) > 20) { out.deferred++; continue; }
    const st = await deliver(r.id as string, { to: r.to_email as string, subject: r.subject as string, html: r.html as string, attachments: r.attachments as Attachment[] | null }, provider);
    if (st === "sent") out.sent++; else out.failed++;
  }
  return out;
}

/** A plain one-button email body. */
export const linkMail = (lines: string[], cta: string, link: string) =>
  `${lines.map((l) => `<p>${esc(l)}</p>`).join("")}<p><a href="${esc(link)}">${esc(cta)}</a></p><p style="color:#666">If you didn't expect this, ignore it.</p>`;
