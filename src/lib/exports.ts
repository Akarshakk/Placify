// Phase 15 downloads: Excel (SheetJS CDN build) and a 2-page PDF summary (pdfkit). Data comes from the same loaders
// as the JSON routes (caller's RLS client), and every export is audited. NAAC and students workbooks live in reports.ts.
import PDFDocument from "pdfkit";
import * as XLSX from "xlsx";
import { AppError, type AuthContext } from "@/lib/api";
import { heatmap, kpis, mockSummaryFor } from "@/lib/analytics";
import { auditUser } from "@/lib/audit";
import { listWorkshops } from "@/lib/market";
import { riskOverview } from "@/lib/risk";

type Ctx = AuthContext & { collegeId: string };
type Cell = string | number | null;

function workbook(sheets: [name: string, rows: Cell[][]][]) {
  const wb = XLSX.utils.book_new();
  for (const [name, rows] of sheets) {
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws["!cols"] = (rows.find((r) => r.length > 1) ?? []).map((_, i) => ({ wch: Math.min(60, Math.max(8, ...rows.map((r) => String(r[i] ?? "").length + 2))) }));
    XLSX.utils.book_append_sheet(wb, ws, name);
  }
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

export async function heatmapXlsx(ctx: Ctx, batch: number, branch?: string) {
  const h = await heatmap(ctx, batch, branch, false);
  const buf = workbook([
    [`Heatmap ${batch}`, [["Skill", "JD demand %", ...h.branches.map((b) => `${b.branch} (${b.students}) % verified`)], ...h.skills.map((s) => [s.name, s.demand_pct, ...s.cells])]],
    ["Biggest gaps", [["Skill", "Branch", "% verified", "JD demand %", "Gap (pts)"], ...h.gaps.map((g) => [g.skill, g.branch, g.pct, g.demand_pct, g.gap])]],
  ]);
  await auditUser(ctx, "report_exported", "reports", null, { report: "heatmap", batch, branch: branch ?? null });
  return buf;
}

/** Only students whose risk flag an officer approved (risk_scores.approval_id set by the risk_flag executor). */
export async function atRiskXlsx(ctx: Ctx, batch?: number) {
  const r = await riskOverview(ctx, batch);
  const approved = r.students.filter((s) => s.approval_id);
  const buf = workbook([
    ["At risk (approved)", [
      ["Roll no.", "Name", "Branch", "Batch", "P(placed)", "Band", "Reasons", "Flag approved / student notified"],
      ...approved.map((s) => {
        const st = s.student as unknown as { full_name: string; roll_no: string | null; branch: string | null; batch: number | null };
        return [st.roll_no, st.full_name, st.branch, st.batch, Math.round(s.prob_placed * 100) / 100, s.band, s.reasons.join("; "), s.notified_at];
      }),
    ]],
    ["Model", [["Model version", r.model.version], ["Note", r.model.note], ["Rows", "Only flags an officer approved; unapproved scores are never exported."]]],
  ]);
  await auditUser(ctx, "report_exported", "reports", null, { report: "at-risk", batch: batch ?? null, rows: approved.length });
  return buf;
}

export async function mockXlsx(ctx: Ctx, batch?: number) {
  const m = await mockSummaryFor(ctx, batch);
  const buf = workbook([
    ["Summary", [["Batch", m.batch ?? "all"], ["Attempts", m.attempts], ["Students", m.students], ["Aptitude avg %", m.avgPerRound.aptitude], ["Coding avg %", m.avgPerRound.coding],
      ["Interview avg %", m.avgPerRound.interview], ["Retakers", m.beforeVsAfter.retakers], ["Retakers' first avg %", m.beforeVsAfter.firstAvg], ["Retakers' latest avg %", m.beforeVsAfter.latestAvg]]],
    ["Weak topics", [["Topic", "Attempts weak on it"], ...m.topWeakTopics.map((t) => [t.topic, t.attempts])]],
    ["Needing help", [["Roll no.", "Name", "Branch", "Latest %", "Weak topics"], ...m.needingHelp.map((s) => [s.roll_no, s.full_name, s.branch, s.latest_pct, s.weak_topics.join(", ")])]],
    ["Before vs after", [["Roll no.", "Name", "Branch", "Attempts", "First %", "Latest %"], ...m.beforeAfter.map((s) => [s.roll_no, s.full_name, s.branch, s.attempts, s.first_pct, s.latest_pct])]],
  ]);
  await auditUser(ctx, "report_exported", "reports", null, { report: "mock-report", batch: batch ?? null, attempts: m.attempts });
  return buf;
}

/** 2-page summary: KPIs, the heatmap's biggest gaps, workshop impact. */
export async function reportPdf(ctx: Ctx, batch: number) {
  const [k, h, w] = await Promise.all([kpis(ctx, batch), heatmap(ctx, batch, undefined, false), listWorkshops(ctx)]);
  const doc = new PDFDocument({ size: "A4", margin: 50, info: { Title: `Placement summary, batch ${batch}`, Author: "Placify" } });
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((res) => doc.on("end", () => res(Buffer.concat(chunks))));

  const h1 = (t: string) => doc.font("Helvetica-Bold").fontSize(18).fillColor("#111").text(t).moveDown(0.3);
  const h2 = (t: string) => doc.moveDown(0.6).font("Helvetica-Bold").fontSize(13).fillColor("#111").text(t).moveDown(0.3);
  const p = (t: string) => doc.font("Helvetica").fontSize(10).fillColor("#333").text(t);
  const row = (cols: string[], widths: number[], bold = false) => {
    const y = doc.y;
    let x = doc.page.margins.left;
    doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(9.5).fillColor("#222");
    cols.forEach((c, i) => {
      doc.text(c, x, y, { width: widths[i] - 6, height: 12, ellipsis: true }); // one line; long names end in …
      x += widths[i];
    });
    doc.x = doc.page.margins.left;
    doc.y = y + 15;
  };
  const fmt = (v: unknown, unit = "") => (v === null || v === undefined ? "–" : `${v}${unit}`);

  h1(`Placement summary · batch ${batch}`);
  p(`${ctx.profile.full_name ?? "Placement cell"} · generated ${new Date().toISOString().slice(0, 10)}${ctx.role === "dept_coord" ? ` · department ${ctx.profile.dept}` : ""}`);
  h2("Key numbers");
  const kp = k.kpis;
  const lines: [string, string, string][] = [
    ["Students in batch", fmt(kp?.students), ""],
    ["Placement rate", fmt(kp?.placement_rate, "%"), k.definitions.placement_rate],
    ["Verified skill coverage", fmt(kp?.verified_skill_coverage, "%"), k.definitions.verified_skill_coverage],
    ["Gap closure rate (90 days)", fmt(kp?.gap_closure_rate, "%"), k.definitions.gap_closure_rate],
    ["Shortlist to offer", fmt(kp?.shortlist_to_offer, "%"), k.definitions.shortlist_to_offer],
    ["Median days to shortlist", fmt(kp?.median_days_to_shortlist), k.definitions.median_days_to_shortlist],
    ["Recruiter engagement (30 days)", fmt(kp?.recruiter_engagement), k.definitions.recruiter_engagement],
  ];
  for (const [label, value, def] of lines) {
    const y = doc.y;
    doc.font("Helvetica-Bold").fontSize(10).fillColor("#111").text(label, 50, y, { width: 170 });
    doc.font("Helvetica-Bold").text(value, 220, y, { width: 60 });
    doc.font("Helvetica").fontSize(8.5).fillColor("#555").text(def, 285, y, { width: 260 });
    doc.x = 50;
    doc.y = Math.max(doc.y, y + 14) + 4;
  }
  h2("Placement rate by batch");
  row(["Batch", "Students", "Placed", "Rate"], [80, 80, 80, 80], true);
  for (const b of k.byBatch) row([String(b.batch), fmt(b.students), fmt(b.placed), fmt(b.placement_rate, "%")], [80, 80, 80, 80]);

  doc.addPage();
  h1("Skill gaps and workshops");
  p(`Skills the college's JDs ask for most, against the share of each branch's ${batch} students with the skill Verified.`);
  h2("Biggest gaps (JD demand minus % verified)");
  row(["Skill", "Branch", "% verified", "JD demand", "Gap"], [170, 70, 80, 80, 60], true);
  for (const g of h.gaps) row([g.skill, g.branch, `${g.pct}%`, `${g.demand_pct}%`, `${g.gap} pts`], [170, 70, 80, 80, 60]);
  h2("Top demanded skills, % verified by branch");
  const bw = Math.min(70, Math.floor(330 / Math.max(1, h.branches.length)));
  row(["Skill", "Demand", ...h.branches.map((b) => b.branch)], [150, 60, ...h.branches.map(() => bw)], true);
  for (const s of h.skills.slice(0, 10)) row([s.name, `${s.demand_pct}%`, ...s.cells.map((c) => `${c}%`)], [150, 60, ...h.branches.map(() => bw)]);
  h2("Workshop impact (% of the cohort not yet verified, before and after)");
  if (!w.length) p("No workshops recorded yet.");
  else {
    row(["Workshop", "Date", "Before", "After", "Change"], [220, 80, 60, 60, 80], true);
    for (const x of w.slice(0, 8)) row([x.title ?? "–", String(x.date ?? "–").slice(0, 10), fmt(x.before_pct, "%"), fmt(x.after_pct, "%"), x.delta === null ? "–" : `${x.delta} pts`], [220, 80, 60, 60, 80]);
  }
  doc.end();
  const buf = await done;
  await auditUser(ctx, "report_exported", "reports", null, { report: "report.pdf", batch });
  return buf;
}

/** University roll-up: per-college aggregates only (the view never returns student rows). */
export async function rollupXlsx(ctx: AuthContext) {
  const { data, error } = await ctx.db.from("v_university_rollup").select("*").order("college_name");
  if (error) throw new AppError(500, "Could not load roll-up", error.message);
  const buf = workbook([
    ["Colleges", [["College", "Students", "Placed", "Placement %", "Students with a verified skill %"],
      ...data.map((c) => [c.college_name, Number(c.students), Number(c.placed), c.students ? Math.round((1000 * Number(c.placed)) / Number(c.students)) / 10 : null, c.verified_coverage_pct === null ? null : Number(c.verified_coverage_pct)])]],
  ]);
  await auditUser(ctx, "report_exported", "reports", null, { report: "university-rollup", colleges: data.length });
  return buf;
}
