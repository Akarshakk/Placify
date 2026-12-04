// DB side of placement reports and the NAAC/NIRF workbook. Students, applications and mock attempts are read with the
// caller's RLS client (dept_coord sees only their department); skill rows are read with the service role for the
// student ids RLS already returned, so nothing outside the caller's scope is counted.
import * as XLSX from "xlsx";
import { AppError, type AuthContext } from "@/lib/api";
import { auditUser } from "@/lib/audit";
import { requirementFromJd } from "@/lib/engines/matching";
import { funnel, heatmap, mockSummary, outcomesByBatch, outcomeStats, type AppRow, type MockRow, type OutcomeRow } from "@/lib/engines/reports";
import { fetchAll } from "@/lib/placement";
import { skillIdMap } from "@/lib/skills";
import { getStaticData } from "@/lib/static-data";
import { createAdminClient } from "@/lib/supabase/admin";

type Ctx = AuthContext & { collegeId: string };
type Student = OutcomeRow & { id: string; full_name: string; roll_no: string | null; cgpa: number | null; active_backlogs: number; target_role: string | null };
const SEASON_DAYS = 180;
const HEATMAP_SKILLS = 12;

export const finalBatch = (now = new Date()) => (now.getUTCMonth() >= 6 ? now.getUTCFullYear() + 1 : now.getUTCFullYear());
/** Batch 2026 graduates in the 2025–26 academic year. */
export const academicYear = (batch: number) => `${batch - 1}–${String(batch).slice(2)}`;

async function students(ctx: Ctx): Promise<Student[]> {
  return fetchAll<Student>((a, b) =>
    ctx.db.from("students").select("id, full_name, roll_no, batch, branch, outcome, ctc_lpa, cgpa, active_backlogs, target_role").order("id").range(a, b),
  ).catch((e: Error) => {
    throw new AppError(500, "Could not load students", e.message);
  });
}

/** student id → set of verified skill slugs. */
async function verifiedSkills(ids: string[]) {
  const slugOf = new Map([...(await skillIdMap())].map(([slug, id]) => [id, slug]));
  const out = new Map<string, Set<string>>();
  for (let i = 0; i < ids.length; i += 150) {
    const rows = await fetchAll<{ student_id: string; skill_id: string }>((a, b) =>
      createAdminClient().from("student_skills").select("student_id, skill_id").in("student_id", ids.slice(i, i + 150)).eq("state", "verified").order("id").range(a, b),
    );
    for (const r of rows) {
      const slug = slugOf.get(r.skill_id);
      if (slug) out.set(r.student_id, (out.get(r.student_id) ?? new Set()).add(slug));
    }
  }
  return out;
}

export async function reportSummary(ctx: Ctx, batch: number) {
  const all = await students(ctx);
  const current = finalBatch();
  const cohort = all.filter((s) => s.batch === batch);
  const ids = cohort.map((s) => s.id);
  const since = new Date(Date.now() - SEASON_DAYS * 86_400_000).toISOString();

  const [apps, mocks, jds, verified] = await Promise.all([
    fetchAll<AppRow>((a, b) =>
      ctx.db.from("applications").select("stage, stage_history, created_at, students!inner(batch)").eq("students.batch", batch).order("id").range(a, b),
    ),
    fetchAll<MockRow>((a, b) =>
      ctx.db
        .from("mock_attempts")
        .select("student_id, aptitude_score, aptitude_max, coding_score, coding_max, interview_score, interview_max, completed_at, students!inner(batch)")
        .eq("status", "completed")
        .eq("students.batch", batch)
        .order("id")
        .range(a, b),
    ),
    ctx.db.from("jds").select("role, extracted").gte("created_at", since),
    verifiedSkills(ids),
  ]).catch((e: Error) => {
    throw new AppError(500, "Could not load report data", e.message);
  });
  if (jds.error) throw new AppError(500, "Could not load JDs", jds.error.message);

  // Heatmap skills: the ones this season's JDs ask for most.
  const share = new Map<string, number>();
  for (const jd of jds.data) for (const s of new Set(requirementFromJd(jd).skills.map((x) => x.slug))) share.set(s, (share.get(s) ?? 0) + 1);
  const names = new Map(getStaticData().skills.map((s) => [s.slug, s.name]));
  const top = [...share]
    .filter(([slug]) => names.has(slug))
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, HEATMAP_SKILLS)
    .map(([slug, n]) => ({ slug, name: names.get(slug)!, demandPct: Math.round((1000 * n) / Math.max(1, jds.data.length)) / 10 }));
  const size = new Map<string, number>();
  const byBranch = new Map<string, Map<string, number>>();
  for (const s of cohort) {
    if (!s.branch) continue;
    size.set(s.branch, (size.get(s.branch) ?? 0) + 1);
    const m = byBranch.get(s.branch) ?? new Map<string, number>();
    for (const slug of verified.get(s.id) ?? []) m.set(slug, (m.get(slug) ?? 0) + 1);
    byBranch.set(s.branch, m);
  }

  const graduated = [...new Set(all.map((s) => s.batch).filter((b): b is number => !!b && b <= current))];
  return {
    batch,
    finalBatch: current,
    scope: ctx.role === "dept_coord" ? ctx.profile.dept : null,
    current: {
      ...outcomeStats(cohort),
      funnel: funnel(apps),
      mock: mockSummary(mocks),
      verifiedPerStudent: ids.length ? Math.round((10 * [...verified.values()].reduce((n, s) => n + s.size, 0)) / ids.length) / 10 : 0,
      withVerified: ids.filter((id) => verified.get(id)?.size).length,
    },
    outcomes: outcomesByBatch(all, graduated).map((o) => ({ ...o, year: academicYear(o.batch), inProgress: o.batch === current })),
    heatmap: { ...heatmap(top, size, byBranch), jds: jds.data.length },
  };
}

// ---------- Exports ----------

const PROGRAMME = (branch: string | null) => (branch ? `B.E. ${branch}` : "B.E.");
const sheet = (rows: (string | number | null)[][], widths: number[]) => {
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws["!cols"] = widths.map((w) => ({ wch: w }));
  return ws;
};
const toBuffer = (wb: XLSX.WorkBook) => XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;

type OfferRow = {
  id: string;
  ctc_lpa: number | null;
  accepted: boolean | null;
  created_at: string;
  application_id: string;
  applications: { student_id: string; drives: { title: string | null; companies: { name: string } | null } | null } | null;
};

/** NAAC 5.2.1–5.2.3 + NIRF Graduation Outcomes workbook. Every current-season placement links to its offer and audit hash. */
export async function naacWorkbook(ctx: Ctx) {
  const all = await students(ctx);
  const current = finalBatch();
  const batches = [...new Set(all.map((s) => s.batch).filter((b): b is number => !!b && b <= current))].sort((a, b) => a - b).slice(-5);
  const years = outcomesByBatch(all, batches).sort((a, b) => a.batch - b.batch);

  const { data: offers, error } = await ctx.db
    .from("offers")
    .select("id, ctc_lpa, accepted, created_at, application_id, applications(student_id, drives(title, companies(name)))")
    .returns<OfferRow[]>();
  if (error) throw new AppError(500, "Could not load offers", error.message);
  const offerOf = new Map<string, OfferRow>();
  for (const o of offers) {
    const sid = o.applications?.student_id;
    if (!sid) continue;
    const prev = offerOf.get(sid);
    // The accepted offer wins; otherwise the best-paid one.
    if (!prev || (o.accepted && !prev.accepted) || (o.accepted === prev.accepted && Number(o.ctc_lpa ?? 0) > Number(prev.ctc_lpa ?? 0))) offerOf.set(sid, o);
  }
  const hashes = new Map<string, { id: number; hash: string }>();
  const offerIds = offers.map((o) => o.id);
  for (let i = 0; i < offerIds.length; i += 150) {
    const { data } = await ctx.db
      .from("audit_log")
      .select("id, entity_id, hash")
      .eq("entity", "offers")
      .in("entity_id", offerIds.slice(i, i + 150))
      .order("id", { ascending: false });
    for (const a of data ?? []) if (!hashes.has(a.entity_id as string)) hashes.set(a.entity_id as string, { id: a.id as number, hash: a.hash as string });
  }

  // Seeded/imported offers have no row-level audit entry; they link to the college's SEED entry, which is in the chain too.
  const { data: seed } = await ctx.db.from("audit_log").select("id, hash").eq("action", "SEED").order("id", { ascending: false }).limit(1).maybeSingle();

  const wb = XLSX.utils.book_new();
  const note = (y: { batch: number }) => (y.batch === current ? `${academicYear(y.batch)} (season in progress)` : academicYear(y.batch));

  const placedRows = all
    .filter((s) => s.outcome === "placed" && s.batch && batches.includes(s.batch))
    .sort((a, b) => (a.batch ?? 0) - (b.batch ?? 0) || (a.branch ?? "").localeCompare(b.branch ?? "") || a.full_name.localeCompare(b.full_name));
  XLSX.utils.book_append_sheet(
    wb,
    sheet(
      [
        ["NAAC 5.2.1: Placement of outgoing students"],
        [],
        ["Year", "Outgoing students", "Placed", "Placement %"],
        ...years.map((y) => [note(y), y.outgoing, y.placed, y.placedPct]),
        [],
        ["Annex: students placed"],
        ["Year", "Name", "Roll no.", "Programme", "Employer", "Package (LPA)", "Offer record"],
        ...placedRows.map((s) => {
          const o = offerOf.get(s.id);
          return [
            academicYear(s.batch!),
            s.full_name,
            s.roll_no,
            PROGRAMME(s.branch),
            o?.applications?.drives?.companies?.name ?? "Not recorded (historical import)",
            o?.ctc_lpa !== null && o?.ctc_lpa !== undefined ? Number(o.ctc_lpa) : s.ctc_lpa !== null ? Number(s.ctc_lpa) : null,
            o?.id ?? "–",
          ];
        }),
      ],
      [24, 28, 16, 14, 34, 14, 38],
    ),
    "5.2.1 Placement",
  );
  XLSX.utils.book_append_sheet(
    wb,
    sheet(
      [
        ["NAAC 5.2.2: Progression to higher education"],
        [],
        ["Year", "Outgoing students", "Higher studies", "%"],
        ...years.map((y) => [note(y), y.outgoing, y.higherStudies, y.outgoing ? Math.round((1000 * y.higherStudies) / y.outgoing) / 10 : 0]),
      ],
      [24, 18, 16, 10],
    ),
    "5.2.2 Higher studies",
  );
  XLSX.utils.book_append_sheet(
    wb,
    sheet(
      [
        ["NAAC 5.2.3: Students qualifying in state/national exams (NET, GATE, GRE and similar)"],
        [],
        ["Year", "Outgoing students", "Qualified"],
        ...years.map((y) => [note(y), y.outgoing, y.competitiveExam]),
      ],
      [24, 18, 12],
    ),
    "5.2.3 Competitive exams",
  );
  const nirfYears = years.filter((y) => y.batch < current).slice(-3);
  XLSX.utils.book_append_sheet(
    wb,
    sheet(
      [
        ["NIRF Graduation Outcomes: per programme, last 3 graduated years"],
        [],
        ["Programme", "Year", "Graduating", "Placed", "Median salary (LPA)", "Higher studies"],
        ...nirfYears.flatMap((y) => y.branches.map((b) => [PROGRAMME(b.branch), academicYear(y.batch), b.outgoing, b.placed, b.medianCtc, b.higherStudies])),
      ],
      [16, 12, 12, 10, 20, 16],
    ),
    "NIRF GO",
  );
  XLSX.utils.book_append_sheet(
    wb,
    sheet(
      [
        ["Branch-wise outcomes"],
        [],
        ["Year", "Branch", "Outgoing", "Placed", "Placement %", "Median package (LPA)", "Highest (LPA)", "Higher studies", "Competitive exams", "Entrepreneurs", "Not placed", "No outcome yet"],
        ...years.flatMap((y) =>
          y.branches.map((b) => [
            note(y),
            b.branch,
            b.outgoing,
            b.placed,
            b.placedPct,
            b.medianCtc,
            b.maxCtc,
            b.higherStudies,
            b.competitiveExam,
            b.entrepreneur,
            b.unplaced,
            b.undecided,
          ]),
        ),
      ],
      [24, 10, 10, 10, 12, 20, 14, 14, 18, 14, 12, 14],
    ),
    "Branch outcomes",
  );
  const byId = new Map(all.map((s) => [s.id, s]));
  XLSX.utils.book_append_sheet(
    wb,
    sheet(
      [
        ["Evidence: each offer recorded in the system, with its audit entry. Verify the chain in Audit log → Check the chain."],
        [],
        ["Student", "Roll no.", "Batch", "Company", "Package (LPA)", "Accepted", "Offer id", "Application id", "Audit entry", "Audit hash", "Audit source"],
        ...offers
          .filter((o) => o.applications && byId.has(o.applications.student_id))
          .map((o) => {
            const s = byId.get(o.applications!.student_id)!;
            const h = hashes.get(o.id);
            return [
              s.full_name,
              s.roll_no,
              s.batch,
              o.applications?.drives?.companies?.name ?? "–",
              o.ctc_lpa !== null ? Number(o.ctc_lpa) : null,
              o.accepted === null ? "Pending" : o.accepted ? "Yes" : "No",
              o.id,
              o.application_id,
              h?.id ?? seed?.id ?? "None",
              h?.hash ?? seed?.hash ?? "No audit entry",
              h ? "offer record" : seed ? "seed import (bulk entry)" : "none",
            ];
          }),
      ],
      [26, 16, 8, 24, 14, 10, 38, 38, 12, 66, 22],
    ),
    "Evidence",
  );
  await auditUser(ctx, "report_exported", "reports", null, { report: "naac", years: batches, offers: offers.length });
  return toBuffer(wb);
}

/** One row per student of a batch. No gender, category or date of birth. */
export async function studentsWorkbook(ctx: Ctx, batch: number) {
  const rows = (await students(ctx)).filter((s) => s.batch === batch).sort((a, b) => (a.roll_no ?? "").localeCompare(b.roll_no ?? ""));
  const verified = await verifiedSkills(rows.map((s) => s.id));
  const names = new Map(getStaticData().skills.map((s) => [s.slug, s.name]));
  const roles = new Map(getStaticData().roles.map((r) => [r.slug, r.name]));
  const OUTCOME: Record<string, string> = {
    placed: "Placed",
    higher_studies: "Higher studies",
    competitive_exam: "Competitive exam",
    entrepreneur: "Entrepreneur",
    unplaced: "Not placed",
  };
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wb,
    sheet(
      [
        ["Roll no.", "Name", "Branch", "CGPA", "Active backlogs", "Target role", "Verified skills", "Skills verified", "Outcome", "Package (LPA)"],
        ...rows.map((s) => {
          const v = [...(verified.get(s.id) ?? [])].map((x) => names.get(x) ?? x).sort();
          return [
            s.roll_no,
            s.full_name,
            s.branch,
            s.cgpa !== null ? Number(s.cgpa) : null,
            s.active_backlogs,
            s.target_role ? (roles.get(s.target_role) ?? s.target_role) : null,
            v.length,
            v.join(", "),
            s.outcome ? OUTCOME[s.outcome] : "In progress",
            s.ctc_lpa !== null ? Number(s.ctc_lpa) : null,
          ];
        }),
      ],
      [16, 26, 8, 7, 15, 24, 15, 60, 16, 14],
    ),
    `Batch ${batch}`,
  );
  await auditUser(ctx, "report_exported", "reports", null, { report: "students", batch, rows: rows.length });
  return toBuffer(wb);
}
