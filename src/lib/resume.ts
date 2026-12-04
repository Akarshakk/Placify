// Resume: load the student's own profile (their RLS client), build it with the pure engine, render PDF (pdfkit) or LaTeX.
import PDFDocument from "pdfkit";
import { AppError, type AuthContext } from "@/lib/api";
import { requirementFromJd } from "@/lib/engines/matching";
import { buildResume, toLatex, type ResumeData, type ResumeInput } from "@/lib/engines/resume";
import { createAdminClient } from "@/lib/supabase/admin";

type Ctx = AuthContext & { collegeId: string };
export type ResumeOpts = { jdId?: string; includeClaimed?: boolean; includeContact?: boolean };

export async function resumeData(ctx: Ctx, opts: ResumeOpts = {}): Promise<ResumeData> {
  const id = ctx.userId;
  const [student, sources, skills, evidence, jd] = await Promise.all([
    ctx.db.from("students").select("full_name, branch, batch, cgpa, pct_10, pct_12, colleges(name)").eq("id", id).single(),
    ctx.db.from("sources").select("type, handle, consent_on").eq("student_id", id),
    ctx.db.from("student_skills").select("state, confidence, skills(slug, name, category)").eq("student_id", id),
    ctx.db.from("evidence").select("type, title, url, meta").eq("student_id", id).in("type", ["repo", "leetcode", "codeforces", "badge", "cert"]),
    // Students can't read JDs under RLS; this one is read for the student's own college only.
    opts.jdId ? createAdminClient().from("jds").select("role, extracted").eq("id", opts.jdId).eq("college_id", ctx.collegeId).maybeSingle() : Promise.resolve({ data: null, error: null }),
  ]);
  for (const r of [student, sources, skills, evidence, jd]) if (r.error) throw new AppError(500, "Could not load the resume data", r.error.message);
  if (opts.jdId && !jd.data) throw new AppError(404, "JD not found");
  const s = student.data!;
  const input: ResumeInput = {
    student: { full_name: s.full_name, branch: s.branch, batch: s.batch, cgpa: s.cgpa === null ? null : Number(s.cgpa), pct_10: s.pct_10 === null ? null : Number(s.pct_10),
      pct_12: s.pct_12 === null ? null : Number(s.pct_12), college: (s.colleges as unknown as { name: string } | null)?.name ?? null, email: ctx.profile.email },
    sources: sources.data!,
    skills: skills.data!.map((k) => {
      const sk = k.skills as unknown as { slug: string; name: string; category: string };
      return { ...sk, state: k.state, confidence: k.confidence === null ? null : Number(k.confidence) };
    }),
    evidence: evidence.data! as ResumeInput["evidence"],
    requirement: jd.data ? requirementFromJd(jd.data) : null,
    includeClaimed: opts.includeClaimed,
    includeContact: opts.includeContact,
  };
  return buildResume(input);
}

export const resumeTex = async (ctx: Ctx, opts: ResumeOpts = {}) => toLatex(await resumeData(ctx, opts));

/**
 * Same layout as the LaTeX template, drawn with pdfkit (no LaTeX needed).
 * ponytail: built-in Helvetica (WinAnsi) only; names outside Latin-1 (e.g. Devanagari) won't render. Embed a Noto TTF with doc.font(path) if that matters.
 */
export async function resumePdf(ctx: Ctx, opts: ResumeOpts = {}): Promise<Buffer> {
  const d = await resumeData(ctx, opts);
  const doc = new PDFDocument({ size: "A4", margins: { top: 45, bottom: 45, left: 45, right: 45 }, info: { Title: `${d.header.name} — resume`, Author: d.header.name } });
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((res) => doc.on("end", () => res(Buffer.concat(chunks))));
  const W = doc.page.width - 90;
  const section = (t: string) => {
    doc.moveDown(0.6).font("Helvetica-Bold").fontSize(12).fillColor("#111").text(t);
    doc.moveTo(45, doc.y + 1).lineTo(45 + W, doc.y + 1).lineWidth(0.6).strokeColor("#888").stroke();
    doc.moveDown(0.35);
  };
  const body = (t: string, opts: PDFKit.Mixins.TextOptions = {}) => doc.font("Helvetica").fontSize(9.5).fillColor("#222").text(t, opts);

  doc.font("Helvetica-Bold").fontSize(20).fillColor("#111").text(d.header.name, { align: "center" });
  const contact = [...(d.header.email ? [d.header.email] : []), ...d.header.links.map((l) => l.label)];
  if (contact.length) doc.font("Helvetica").fontSize(9).fillColor("#333").text(contact.join("  |  "), { align: "center" });

  section("Education");
  const e = d.education;
  doc.font("Helvetica-Bold").fontSize(10).fillColor("#111").text(`${e.programme}${e.college ? `, ${e.college}` : ""}`, { continued: !!e.batch });
  if (e.batch) doc.font("Helvetica").text(`   Batch of ${e.batch}`);
  body([e.cgpa !== null ? `CGPA ${e.cgpa.toFixed(2)}` : null, e.pct_12 !== null ? `Class XII ${e.pct_12}%` : null, e.pct_10 !== null ? `Class X ${e.pct_10}%` : null].filter(Boolean).join("     "));

  section("Skills");
  if (!d.skills.verified.length) body("No verified skills yet.");
  for (const g of d.skills.verified) {
    doc.font("Helvetica-Bold").fontSize(9.5).fillColor("#111").text(`${g.category}: `, { continued: true });
    body(g.items.join(", "));
  }
  doc.font("Helvetica-Oblique").fontSize(8.5).fillColor("#555").text("Skills above are verified from public evidence (code, coding profiles, certificates).");
  if (d.skills.claimed.length) {
    doc.font("Helvetica-Bold").fontSize(9.5).fillColor("#111").text("Also learning (not yet verified): ", { continued: true });
    body(d.skills.claimed.join(", "));
  }

  if (d.projects.length) {
    section("Projects");
    for (const p of d.projects) {
      doc.font("Helvetica-Bold").fontSize(10).fillColor("#111").text(p.name, { link: p.url, underline: false, continued: !!p.tech.length });
      if (p.tech.length) doc.font("Helvetica-Oblique").fontSize(9).fillColor("#444").text(`  —  ${p.tech.join(", ")}`, { link: null });
      body(p.description);
      doc.font("Helvetica").fontSize(8.5).fillColor("#1a4d8f").text(p.url, { link: p.url }).moveDown(0.25);
    }
  }
  if (d.achievements.length) {
    section("Achievements");
    for (const a of d.achievements) body(`•  ${a}`);
  }
  if (d.tailoredFor) doc.moveDown(0.8).font("Helvetica-Oblique").fontSize(7.5).fillColor("#888").text(`Ordered for: ${d.tailoredFor}`);
  doc.end();
  return done;
}

/** On apply: render the PDF for the drive's JD, store it at evidence/<uid>/resumes/<application>.pdf, set applications.resume_url (the storage path). */
export async function storeApplicationResume(ctx: Ctx, applicationId: string, jdId: string | null) {
  const pdf = await resumePdf(ctx, { jdId: jdId ?? undefined });
  const path = `${ctx.userId}/resumes/${applicationId}.pdf`;
  const admin = createAdminClient();
  const up = await admin.storage.from("evidence").upload(path, pdf, { contentType: "application/pdf", upsert: true });
  if (up.error) throw new Error(`resume upload: ${up.error.message}`);
  const { error } = await admin.from("applications").update({ resume_url: path }).eq("id", applicationId).eq("student_id", ctx.userId);
  if (error) throw new Error(`resume_url: ${error.message}`);
  return path;
}
