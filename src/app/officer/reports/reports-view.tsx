"use client";
// Reports: this season's numbers for a batch, outcomes of every graduated batch, a skill × branch heatmap,
// and Excel downloads (NAAC/NIRF workbook, student list). Downloads are audited.
import Link from "next/link";
import { useState } from "react";
import { useApi } from "@/components/api-client";
import { kit } from "@/components/officer/kit";
import { useStaff } from "@/components/officer/shell";
import { Loader, PageHeader, ui } from "@/components/student/ui";
import x from "@/components/officer/insights.module.css";

type Stats = {
  outgoing: number;
  placed: number;
  higherStudies: number;
  competitiveExam: number;
  entrepreneur: number;
  unplaced: number;
  undecided: number;
  placedPct: number;
  progressionPct: number;
  medianCtc: number | null;
  maxCtc: number | null;
};
type Summary = {
  batch: number;
  finalBatch: number;
  scope: string | null;
  current: Stats & {
    funnel: { applied: number; shortlisted: number; offered: number; shortlistRate: number; shortlistToOffer: number; medianDaysToShortlist: number | null };
    mock: { attempts: number; students: number; aptitude: number | null; coding: number | null; interview: number | null; retakers: number; firstAvg: number | null; latestAvg: number | null };
    verifiedPerStudent: number;
    withVerified: number;
  };
  outcomes: (Stats & { batch: number; year: string; inProgress: boolean; branches: (Stats & { branch: string })[] })[];
  heatmap: { jds: number; branches: { branch: string; students: number }[]; rows: { slug: string; name: string; demandPct: number; cells: number[]; overall: number }[] };
};

const thisBatch = () => (new Date().getUTCMonth() >= 6 ? new Date().getUTCFullYear() + 1 : new Date().getUTCFullYear());
const lpa = (v: number | null) => (v === null ? "–" : `₹${v} LPA`);
// Verified share → cell colour: red under 20%, amber under 50%, green from there.
const heat = (p: number) => (p < 20 ? "#f6dcd9" : p < 35 ? "#f8e7c8" : p < 50 ? "#f3efd6" : p < 70 ? "#dcebdc" : "#c3e0cc");

export default function ReportsView() {
  const { canDecide } = useStaff();
  const final = thisBatch();
  const [b, setBatch] = useState(final);
  const q = useApi<Summary>(`/api/officer/reports?batch=${b}`);

  return (
    <>
      <PageHeader
        title="Reports"
        lede="This season's numbers, how past batches did, and where each branch's skills stand. Downloads are ready for NAAC and NIRF, and every placement in them links back to its record."
        actions={
          canDecide && (
            <a className={`${ui.btn} ${ui.primary}`} href="/api/officer/reports/export/naac" download>
              Download NAAC/NIRF workbook
            </a>
          )
        }
      />
      <div className={kit.toolbar}>
        <div className={kit.filters}>
          <select className={kit.select} aria-label="Batch" value={b} onChange={(e) => setBatch(Number(e.target.value))}>
            {[final, final + 1].map((v) => (
              <option key={v} value={v}>
                {v} batch
              </option>
            ))}
          </select>
          {canDecide && (
            <a className={`${ui.btn} ${ui.ghost}`} href={`/api/officer/reports/export/students?batch=${b}`} download>
              Download the {b} student list
            </a>
          )}
        </div>
      </div>

      <Loader q={q} label="Putting the numbers together…">
        {(r) => {
          const c = r.current;
          return (
            <>
              <section className={x.kpis} aria-label={`${r.batch} batch this season`}>
                <Kpi label="Placed so far" value={`${c.placedPct}%`} sub={`${c.placed} of ${c.outgoing} students`} />
                <Kpi label="Median package" value={lpa(c.medianCtc)} sub={c.maxCtc ? `Highest ${lpa(c.maxCtc)}` : "No offers yet"} />
                <Kpi label="Applications shortlisted" value={`${c.funnel.shortlistRate}%`} sub={`${c.funnel.shortlisted} of ${c.funnel.applied}; ${c.funnel.shortlistToOffer}% of those got an offer`} />
                <Kpi label="Days to a shortlist" value={c.funnel.medianDaysToShortlist === null ? "–" : `${c.funnel.medianDaysToShortlist}`} sub="Median, from applying" />
                <Kpi label="Verified skills per student" value={`${c.verifiedPerStudent}`} sub={`${c.withVerified} students have at least one`} />
                <Kpi
                  label="Mock drive average"
                  value={c.mock.attempts ? `${Math.round(((c.mock.aptitude ?? 0) + (c.mock.coding ?? 0) + (c.mock.interview ?? 0)) / 3)}%` : "–"}
                  sub={c.mock.retakers ? `Retakers went from ${c.mock.firstAvg}% to ${c.mock.latestAvg}%` : `${c.mock.attempts} attempts`}
                />
              </section>

              <section className={kit.section} aria-labelledby="heat-title">
                <div className={kit.sectionHead}>
                  <h2 id="heat-title" className={kit.h2}>
                    Skills by branch, {r.batch} batch
                  </h2>
                  <Link href="/officer/market" className={ui.textLink}>
                    Close a gap with a workshop
                  </Link>
                </div>
                <p className={kit.note} style={{ marginTop: 0, marginBottom: 12 }}>
                  Share of each branch with the skill verified, for the skills this season&apos;s {r.heatmap.jds} job descriptions ask for most.
                </p>
                <div className={kit.tableWrap}>
                  <table className={kit.table}>
                    <thead>
                      <tr>
                        <th>Skill</th>
                        <th className={kit.num}>In JDs</th>
                        {r.heatmap.branches.map((br) => (
                          <th key={br.branch} className={kit.num}>
                            {br.branch}
                            <span className={kit.sub}>{br.students}</span>
                          </th>
                        ))}
                        <th className={kit.num}>All</th>
                      </tr>
                    </thead>
                    <tbody>
                      {r.heatmap.rows.map((row) => (
                        <tr key={row.slug}>
                          <td className={kit.primaryCell}>{row.name}</td>
                          <td className={kit.num}>{row.demandPct}%</td>
                          {row.cells.map((p, i) => (
                            <td key={i} className={kit.num} style={{ background: heat(p) }}>
                              {p}%
                            </td>
                          ))}
                          <td className={kit.num} style={{ fontWeight: 600 }}>
                            {row.overall}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className={kit.section} aria-labelledby="out-title">
                <div className={kit.sectionHead}>
                  <h2 id="out-title" className={kit.h2}>
                    Outcomes by graduating year
                  </h2>
                </div>
                <div className={kit.tableWrap}>
                  <table className={kit.table}>
                    <thead>
                      <tr>
                        <th>Year</th>
                        <th className={kit.num}>Outgoing</th>
                        <th className={kit.num}>Placed</th>
                        <th className={kit.num}>Higher studies</th>
                        <th className={kit.num}>Competitive exams</th>
                        <th className={kit.num}>Placed or progressed</th>
                        <th className={kit.num}>Median package</th>
                      </tr>
                    </thead>
                    <tbody>
                      {r.outcomes.map((o) => (
                        <tr key={o.batch}>
                          <td className={kit.nowrap}>
                            {o.year}
                            <span className={kit.sub}>{o.inProgress ? "Season in progress" : `Batch ${o.batch}`}</span>
                          </td>
                          <td className={kit.num}>{o.outgoing}</td>
                          <td className={kit.num}>
                            {o.placed} <span className={kit.muted}>({o.placedPct}%)</span>
                          </td>
                          <td className={kit.num}>{o.higherStudies}</td>
                          <td className={kit.num}>{o.competitiveExam}</td>
                          <td className={kit.num}>{o.progressionPct}%</td>
                          <td className={kit.num}>{lpa(o.medianCtc)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className={kit.note}>
                  The NAAC/NIRF workbook has these figures per branch (5.2.1, 5.2.2, 5.2.3, NIRF Graduation Outcomes) plus an Evidence sheet tying each offer to
                  its audit entry.
                </p>
              </section>
            </>
          );
        }}
      </Loader>
    </>
  );
}

function Kpi({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className={x.kpi}>
      <span className={x.kpiLabel}>{label}</span>
      <strong className={x.kpiValue}>{value}</strong>
      <span className={x.kpiSub}>{sub}</span>
    </div>
  );
}
