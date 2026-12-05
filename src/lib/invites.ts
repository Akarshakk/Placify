// Phase 16: bulk company invites, the public invite link (token = credential), the scheduler agent
// (slot_allocation proposals) and its executor, parse-reply, and the role-scoped calendar.
import { randomBytes } from "node:crypto";
import { z } from "zod";
import holidays from "../../data/holidays.json";
import { AppError, type AuthContext } from "@/lib/api";
import { extractJd } from "@/lib/agents/jd-extractor";
import { proposeAction, type Approval } from "@/lib/approvals";
import { audit, auditUser } from "@/lib/audit";
import { buildIcs, freeSlots, istDay, pickSlot, type CalendarEvent } from "@/lib/engines/calendar";
import { env } from "@/lib/env";
import { generateJSON } from "@/lib/llm";
import { sendTemplate } from "@/lib/mail";
import { collegeOfficerIds, notify } from "@/lib/notify";
import { createAdminClient } from "@/lib/supabase/admin";

type Ctx = AuthContext & { collegeId: string };
const today = () => istDay(new Date());
const appUrl = (path: string) => `${env.APP_URL.replace(/\/$/, "")}${path}`;
export const inviteLink = (token: string) => appUrl(`/invite/${token}`);

/** Days that already hold something at this college: drives (+ dated rounds), workshops, invite holds, holidays. */
export async function busyDays(collegeId: string, exceptInvite?: string) {
  const db = createAdminClient();
  const [drives, workshops, holds] = await Promise.all([
    db.from("drives").select("drive_date, rounds").eq("college_id", collegeId).not("drive_date", "is", null).neq("status", "cancelled"),
    db.from("workshops").select("date").eq("college_id", collegeId).not("date", "is", null),
    db.from("invites").select("id, picked_slot").eq("college_id", collegeId).eq("status", "accepted").is("drive_id", null).not("picked_slot", "is", null),
  ]);
  const busy = new Set<string>(holidays.days);
  for (const d of drives.data ?? []) {
    busy.add(istDay(d.drive_date as string));
    for (const r of Array.isArray(d.rounds) ? (d.rounds as { date?: string }[]) : []) if (r?.date) busy.add(istDay(r.date));
  }
  for (const w of workshops.data ?? []) busy.add(w.date as string);
  for (const h of holds.data ?? []) if (h.id !== exceptInvite) busy.add(istDay(h.picked_slot as string));
  return busy;
}

// ── send
export async function sendInvites(ctx: Ctx, body: { company_ids?: string[]; allPrevious?: boolean; template_id?: string }) {
  let q = ctx.db.from("companies").select("id, name, contact_email, history");
  if (body.company_ids) q = q.in("id", body.company_ids);
  const { data: companies, error } = await q;
  if (error) throw new AppError(500, "Could not load companies", error.message);
  // "Previous" = has hired here before (history) or ran a drive here.
  let targets = companies;
  if (body.allPrevious) {
    const { data: ran } = await ctx.db.from("drives").select("company_id");
    const ranIds = new Set((ran ?? []).map((d) => d.company_id as string));
    targets = companies.filter((c) => ranIds.has(c.id) || (c.history && Object.keys(c.history as object).length));
  }
  if (body.company_ids && targets.length !== body.company_ids.length) throw new AppError(404, "Company not found");
  if (!targets.length) throw new AppError(400, "No companies to invite");
  const { data: college } = await ctx.db.from("colleges").select("name").eq("id", ctx.collegeId).single();
  const out = [];
  for (const c of targets) {
    const token = randomBytes(18).toString("base64url"); // 24 chars
    const { data: inv, error: e } = await ctx.db.from("invites").insert({ college_id: ctx.collegeId, company_id: c.id, token, status: "sent", sent_at: new Date().toISOString() })
      .select("id").single();
    if (e) throw new AppError(500, "Could not create invite", e.message);
    const mail = c.contact_email
      ? await sendTemplate("invite", c.contact_email as string, ctx.collegeId, { company: c.name as string, college: college?.name, invite_link: inviteLink(token), contact: ctx.profile.email }, { templateId: body.template_id })
      : null;
    out.push({ invite_id: inv.id, company_id: c.id, company: c.name, link: inviteLink(token), mail: mail ? { id: mail.id, provider: mail.provider, status: mail.status } : null });
  }
  await auditUser(ctx, "invites_sent", "invites", null, { count: out.length, template_id: body.template_id ?? null, allPrevious: !!body.allPrevious });
  return { sent: out.length, invites: out };
}

// ── public link
async function byToken(token: string) {
  const { data } = await createAdminClient().from("invites").select("id, college_id, company_id, status, picked_slot, response, clicked_at, colleges(name), companies(name, history)")
    .eq("token", token).maybeSingle();
  if (!data) throw new AppError(404, "Invite not found");
  return data as typeof data & { colleges: { name: string }; companies: { name: string; history: Record<string, unknown> | null } };
}

/** No auth: the token is the credential. Marks the invite clicked once; returns clash-free weekdays for 10 weeks. */
export async function publicInvite(token: string) {
  const inv = await byToken(token);
  if (inv.status === "sent") {
    await createAdminClient().from("invites").update({ status: "clicked", clicked_at: new Date().toISOString() }).eq("id", inv.id).eq("status", "sent");
    await audit({ collegeId: inv.college_id, actorId: null, actorType: "system", action: "invite_clicked", entity: "invites", entityId: inv.id, payload: {} });
  }
  const { data: jds } = await createAdminClient().from("jds").select("role").eq("college_id", inv.college_id).eq("company_id", inv.company_id);
  const rolesHint = [...new Set([...(jds ?? []).map((j) => j.role as string), ...((inv.companies.history?.roles as string[] | undefined) ?? [])].filter(Boolean))].slice(0, 5);
  const open = ["sent", "clicked"].includes(inv.status);
  return {
    college: inv.colleges.name, company: inv.companies.name, status: inv.status === "sent" ? "clicked" : inv.status, rolesHint,
    availableSlots: open ? freeSlots(today(), await busyDays(inv.college_id, inv.id)) : [],
    response: open ? null : inv.response,
  };
}

export const InviteToken = z.string().regex(/^[A-Za-z0-9_-]{20,40}$/, "Invalid invite token");

export const Respond = z.object({
  accept: z.boolean(),
  preferredSlots: z.array(z.iso.date()).min(1).max(3).optional(),
  roles: z.array(z.string().trim().min(2).max(80)).max(10).default([]),
  headcount: z.number().int().min(1).max(1000).optional(),
  ctcRange: z.string().trim().max(40).optional(),
  contact: z.object({ name: z.string().trim().max(80).optional(), email: z.email().optional(), phone: z.string().trim().max(20).optional() }).strict().optional(),
  jdText: z.string().trim().min(50).max(50_000).optional(),
}).strict().refine((b) => !b.accept || b.preferredSlots?.length, { message: "preferredSlots is required when accepting", path: ["preferredSlots"] });
export type RespondBody = z.infer<typeof Respond>;

/** Company's answer (public link or officer-applied reply). Accept → the scheduler proposes a slot for approval. */
export async function respond(inviteId: string, body: RespondBody, by: { userId: string | null }) {
  const db = createAdminClient();
  const { data: inv } = await db.from("invites").select("id, college_id, company_id, status, companies(name)").eq("id", inviteId).single();
  if (!inv) throw new AppError(404, "Invite not found");
  if (!["sent", "clicked"].includes(inv.status as string)) throw new AppError(409, `Invite already ${inv.status}`);
  const company = (inv.companies as unknown as { name: string }).name;
  let jdId: string | null = null;
  if (body.accept && body.jdText) {
    const extracted = await extractJd(body.jdText, body.roles[0] ?? "Software Engineer", by.userId ?? `invite:${inv.id}`);
    const { data: jd, error } = await db.from("jds").insert({ college_id: inv.college_id, company_id: inv.company_id, role: extracted.role, text: body.jdText, extracted, ctc_lpa: extracted.ctc_lpa })
      .select("id").single();
    if (error) throw new AppError(500, "Could not save the JD", error.message);
    jdId = jd.id;
  }
  const { jdText: _jd, ...response } = body;
  void _jd;
  const now = new Date().toISOString();
  let proposal = null;
  if (body.accept) {
    const pick = pickSlot(body.preferredSlots!, await busyDays(inv.college_id as string, inv.id as string), today());
    if (!pick.slot) throw new AppError(409, "No free weekday in the next 10 weeks");
    const { data: updated } = await db.from("invites").update({ status: "accepted", responded_at: now, response, jd_id: jdId, picked_slot: `${pick.slot}T10:00:00+05:30` })
      .eq("id", inv.id).in("status", ["sent", "clicked"]).select("id");
    if (!updated?.length) throw new AppError(409, "Invite already answered");
    const note = pick.preferred
      ? `Earliest preferred date with no clash.${pick.clashes.length ? ` Skipped (clash): ${pick.clashes.join(", ")}.` : ""}`
      : `All preferred dates clash (${pick.clashes.join(", ")}); proposing the nearest free date instead.`;
    const a = await proposeAction({ collegeId: inv.college_id as string, type: "slot_allocation", proposedBy: "scheduler-agent",
      payload: { invite_id: inv.id, company_id: inv.company_id, company, slot: pick.slot, preferred: body.preferredSlots, clashes: pick.clashes, alternatives: pick.alternatives,
        roles: body.roles, headcount: body.headcount ?? null, jd_id: jdId, venue: "Placement cell", note } });
    proposal = { approval_id: a.id, slot: pick.slot, preferred: pick.preferred, alternatives: pick.alternatives, note };
  } else {
    const { data: updated } = await db.from("invites").update({ status: "declined", responded_at: now, response }).eq("id", inv.id).in("status", ["sent", "clicked"]).select("id");
    if (!updated?.length) throw new AppError(409, "Invite already answered");
  }
  await audit({ collegeId: inv.college_id as string, actorId: by.userId, actorType: by.userId ? "user" : "system", action: "invite_responded", entity: "invites", entityId: inv.id as string,
    payload: { accept: body.accept, preferred: body.preferredSlots ?? [], roles: body.roles, jd_id: jdId, approval_id: proposal?.approval_id ?? null } });
  return { status: body.accept ? "accepted" : "declined", jd_id: jdId, proposal };
}

/** Executor for slot_allocation: re-check the clash, create a draft drive, mail the company a .ics, notify officers. */
export async function executeSlotAllocation(approval: Approval, ctx: AuthContext) {
  const p = { ...approval.payload, ...(approval.payload_override ?? {}), invite_id: approval.payload.invite_id } as
    { invite_id: string; company_id?: string; company?: string; slot: string; roles?: string[]; jd_id?: string | null; venue?: string };
  const asked = String(p.slot).slice(0, 10);
  const { data: inv } = await ctx.db.from("invites").select("id, college_id, company_id, status, drive_id, jd_id, response, companies(name, contact_email), colleges(name)")
    .eq("id", p.invite_id).maybeSingle();
  if (!inv) throw new AppError(404, "Invite not found");
  if (inv.drive_id) return { drive_id: inv.drive_id, slot: asked, already: true }; // idempotent
  // Re-check: the approval is already decided, so a slot taken meanwhile moves to the nearest free day (reported) instead of failing.
  const pick = pickSlot([asked], await busyDays(inv.college_id as string, inv.id as string), today());
  if (!pick.slot) throw new AppError(409, "No free weekday in the next 10 weeks");
  const day = pick.slot;
  const co = inv.companies as unknown as { name: string; contact_email: string | null };
  const college = (inv.colleges as unknown as { name: string }).name;
  const role = p.roles?.[0] ?? (inv.response as { roles?: string[] } | null)?.roles?.[0] ?? "Campus drive";
  const { data: drive, error } = await ctx.db.from("drives").insert({ college_id: inv.college_id, company_id: inv.company_id, jd_id: inv.jd_id ?? p.jd_id ?? null,
    title: `${co.name} — ${role}`, drive_date: `${day}T10:00:00+05:30`, status: "draft" }).select("id, title, drive_date").single();
  if (error) throw new AppError(500, "Could not create the drive", error.message);
  await ctx.db.from("invites").update({ drive_id: drive.id, picked_slot: `${day}T10:00:00+05:30` }).eq("id", inv.id);
  const to = (inv.response as { contact?: { email?: string } } | null)?.contact?.email ?? co.contact_email;
  const ics = buildIcs({ uid: `drive-${drive.id}@placify`, day, summary: `${co.name} campus drive at ${college}`, location: `${college}, ${p.venue ?? "Placement cell"}`,
    description: `Campus placement drive (${role}). Confirmed by the placement cell.` });
  const mail = to ? await sendTemplate("slot_confirmed", to, inv.college_id as string, { company: co.name, college, detail: day, contact: ctx.profile.email }, { ics }) : null;
  await notify(await collegeOfficerIds(inv.college_id as string), { title: `Drive scheduled: ${co.name}`, body: `${co.name} confirmed for ${day}. The drive is a draft: add rules and publish.`, link: `/drives/${drive.id}` });
  await auditUser({ ...ctx, collegeId: inv.college_id as string }, "slot_allocated", "drives", drive.id, { approval_id: approval.id, invite_id: inv.id, slot: day, mail: mail?.status ?? null });
  return { drive_id: drive.id, slot: day, moved: day !== asked ? { from: asked, reason: "clash found at approval time" } : null,
    mail: mail ? { id: mail.id, provider: mail.provider, status: mail.status } : null };
}

// ── parse a free-text reply (ONE LLM call) → editable draft, not saved
const Draft = z.object({
  decision: z.enum(["accept", "decline", "unclear"]),
  dates: z.array(z.string()).max(3),
  roles: z.array(z.string()).max(10),
  headcount: z.number().int().nullable(),
  contact: z.object({ name: z.string().nullable(), email: z.string().nullable(), phone: z.string().nullable() }),
});
export async function parseReply(text: string, company: string) {
  const draft = await generateJSON({
    schema: Draft,
    system: "You read a company's email reply to a campus placement invitation. Extract only what the email says; never invent dates, roles or contacts. Dates as YYYY-MM-DD (assume the next occurrence after today). Use null/[] when absent.",
    prompt: `Today: ${today()}. Company: ${company}.\nReply:\n"""${text.slice(0, 6000)}"""`,
  });
  const dates = draft.dates.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).slice(0, 3);
  return { ...draft, dates, note: "Draft only: check it, edit it, then POST it to /api/officer/invites/:id/apply-reply." };
}

// ── calendar
export async function calendar(ctx: AuthContext & { collegeId: string | null }, from: string, to: string, companyId?: string): Promise<CalendarEvent[]> {
  const inRange = (d: string) => d >= from && d <= to;
  const events: CalendarEvent[] = [];
  const pushDrive = (d: { id: string; title: string | null; drive_date: string | null; rounds: unknown }) => {
    if (d.drive_date && inRange(istDay(d.drive_date))) events.push({ id: `drive:${d.id}`, kind: "drive", title: d.title ?? "Drive", date: istDay(d.drive_date), ref: d.id });
    for (const [i, r] of (Array.isArray(d.rounds) ? (d.rounds as { name?: string; date?: string }[]) : []).entries())
      if (r?.date && inRange(istDay(r.date))) events.push({ id: `round:${d.id}:${i}`, kind: "round", title: `${d.title ?? "Drive"}: ${r.name ?? `round ${i + 1}`}`, date: istDay(r.date), ref: d.id });
  };
  const fromTs = `${from}T00:00:00+05:30`, toTs = `${to}T23:59:59+05:30`;
  if (ctx.role === "student") {
    const { data: apps } = await ctx.db.from("applications").select("drive_id").eq("student_id", ctx.userId).neq("stage", "withdrawn");
    const ids = (apps ?? []).map((a) => a.drive_id as string);
    if (ids.length) for (const d of (await ctx.db.from("drives").select("id, title, drive_date, rounds").in("id", ids)).data ?? []) pushDrive(d);
    const { data: st } = await ctx.db.from("students").select("batch, branch").eq("id", ctx.userId).single();
    const { data: ws } = await createAdminClient().from("workshops").select("id, title, date, batch, branch").eq("college_id", ctx.collegeId!).gte("date", from).lte("date", to);
    for (const w of ws ?? []) if ((!w.batch || w.batch === st?.batch) && (!w.branch || w.branch === st?.branch)) events.push({ id: `workshop:${w.id}`, kind: "workshop", title: w.title ?? "Workshop", date: w.date as string, ref: w.id });
  } else if (ctx.role === "recruiter") {
    // RLS shows only drives the recruiter was given access to; also keep to their own company.
    for (const d of (await ctx.db.from("drives").select("id, title, drive_date, rounds, company_id").eq("company_id", companyId!).gte("drive_date", fromTs).lte("drive_date", toTs)).data ?? []) pushDrive(d);
  } else {
    const [drives, ws, holds] = await Promise.all([
      ctx.db.from("drives").select("id, title, drive_date, rounds").gte("drive_date", fromTs).lte("drive_date", toTs),
      ctx.db.from("workshops").select("id, title, date").gte("date", from).lte("date", to),
      ctx.db.from("invites").select("id, picked_slot, companies(name)").eq("status", "accepted").is("drive_id", null).gte("picked_slot", fromTs).lte("picked_slot", toTs),
    ]);
    for (const d of drives.data ?? []) pushDrive(d);
    for (const w of ws.data ?? []) events.push({ id: `workshop:${w.id}`, kind: "workshop", title: w.title ?? "Workshop", date: w.date as string, ref: w.id });
    for (const h of holds.data ?? []) events.push({ id: `hold:${h.id}`, kind: "invite_hold", title: `Held for ${(h.companies as unknown as { name: string } | null)?.name ?? "a company"} (awaiting approval)`, date: istDay(h.picked_slot as string), ref: h.id });
    for (const day of holidays.days) if (inRange(day)) events.push({ id: `holiday:${day}`, kind: "holiday", title: "Holiday", date: day });
  }
  return events.sort((a, b) => a.date.localeCompare(b.date) || a.kind.localeCompare(b.kind));
}
