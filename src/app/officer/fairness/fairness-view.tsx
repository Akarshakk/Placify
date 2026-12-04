"use client";
// Fairness: for every drive, how each group fares at each step (eligible, shortlisted, offered) against the best group.
// Under four-fifths of the best group's rate is flagged for a human to look at. Flags also arrive in Approvals.
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { useApi } from "@/components/api-client";
import { kit, SidePanel } from "@/components/officer/kit";
import type { FairnessDrive, FairnessSummary, FairStage } from "@/components/officer/types";
import { fmtDate, Loader, PageHeader, ui } from "@/components/student/ui";
import x from "@/components/officer/insights.module.css";

const ATTR_LABEL: Record<string, string> = {
  gender: "Gender",
  category: "Category",
  branch: "Branch",
  tier: "College tier",
  gender_x_category: "Gender and category",
};
const STAGE_LABEL: Record<string, string> = {
  eligible: "Found eligible, out of everyone checked",
  shortlisted: "Shortlisted, out of everyone who applied",
  offered: "Offered, out of everyone shortlisted",
  offer: "Offered, out of everyone shortlisted",
};
const COLS = ["gender", "category", "gender_x_category", "branch"];

export function Ratio({ v }: { v: number | null | undefined }) {
  if (v === null || v === undefined) return <span className={kit.muted}>–</span>;
  return <span className={`${kit.ratio} ${v < 0.8 ? kit.ratioLow : ""}`}>{v < 0.8 ? Math.min(79, Math.floor(v * 100)) : Math.round(v * 100)}%</span>;
}

export default function FairnessView() {
  const q = useApi<FairnessSummary>("/api/officer/fairness/summary");
  const [openId, setOpenId] = useState<string | null>(useSearchParams().get("drive"));
  const openRow = q.data?.drives.find((d) => d.drive.id === openId);

  return (
    <>
      <PageHeader
        title="Fairness"
        lede="For every drive, each group's selection rate compared with the best group's. Under 80% is flagged for you to look into. A flag is a prompt to check, not proof of bias."
      />
      <Loader q={q} label="Checking drives…">
        {(f) => {
          const cols = COLS.filter((c) => f.drives.some((d) => d.worstRatio[c] !== null && d.worstRatio[c] !== undefined));
          return (
            <>
              <p className={x.summary}>
                <strong>{f.flaggedDrives}</strong> of {f.drives.length} drives with selections so far {f.flaggedDrives === 1 ? "has" : "have"} at least one
                flag. Reviews the fairness agent raised wait in{" "}
                <Link href="/officer/approvals" className={ui.textLink}>
                  Approvals
                </Link>
                .
              </p>
              <div className={kit.tableWrap}>
                <table className={kit.table}>
                  <thead>
                    <tr>
                      <th>Drive</th>
                      <th>Date</th>
                      {cols.map((c) => (
                        <th key={c} className={kit.num}>
                          {ATTR_LABEL[c]}
                        </th>
                      ))}
                      <th className={kit.num}>Flags</th>
                    </tr>
                  </thead>
                  <tbody>
                    {f.drives.map((d) => (
                      <tr key={d.drive.id} data-click aria-selected={d.drive.id === openId} onClick={() => setOpenId(d.drive.id)}>
                        <td>
                          <button type="button" className={kit.rowLink} onClick={() => setOpenId(d.drive.id)}>
                            {d.drive.title ?? "Drive"}
                          </button>
                        </td>
                        <td className={kit.nowrap}>{fmtDate(d.drive.drive_date)}</td>
                        {cols.map((c) => (
                          <td key={c} className={kit.num}>
                            <Ratio v={d.worstRatio[c]} />
                          </td>
                        ))}
                        <td className={kit.num}>{d.flags ? <strong style={{ color: "#9b2c24" }}>{d.flags}</strong> : <span className={kit.muted}>0</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className={kit.note}>
                Each cell is the lowest group&apos;s rate as a share of the best group&apos;s, at any step of that drive. {f.methodology}
              </p>
            </>
          );
        }}
      </Loader>

      <SidePanel open={!!openId} onClose={() => setOpenId(null)} kicker="Fairness check" title={openRow?.drive.title ?? "Drive"} wide>
        {openId && <DriveFairness key={openId} driveId={openId} />}
      </SidePanel>
    </>
  );
}

function DriveFairness({ driveId }: { driveId: string }) {
  const q = useApi<FairnessDrive>(`/api/officer/fairness?drive_id=${driveId}`);
  return (
    <>
      <p style={{ marginTop: 10 }}>
        <Link href={`/officer/drives/${driveId}`} className={ui.textLink}>
          Open the drive
        </Link>
      </p>
      <Loader q={q} label="Working out selection rates…">
        {(f) => (
          <>
            {f.stages.map((st) => (
              <Stage key={st.stage} st={st} />
            ))}
          </>
        )}
      </Loader>
    </>
  );
}

function Stage({ st }: { st: FairStage }) {
  const attrs = st.attributes.filter((a) => a.groups.length);
  return (
    <section>
      <h3 className={kit.panelSub}>{STAGE_LABEL[st.stage] ?? st.stage}</h3>
      <p className={kit.muted} style={{ fontSize: 13.5, marginBottom: 10 }}>
        {st.selected} of {st.pool} students. {Math.round(st.consentCoverage * 100)}% shared gender and category for this check.
      </p>
      {attrs.length === 0 ? (
        <p className={kit.muted}>Not enough students yet to compare groups.</p>
      ) : (
        <div className={kit.tableWrap}>
          <table className={kit.table}>
            <thead>
              <tr>
                <th>Group</th>
                <th className={kit.num}>Students</th>
                <th className={kit.num}>Selected</th>
                <th className={kit.num}>Rate</th>
                <th className={kit.num}>vs best group</th>
              </tr>
            </thead>
            {attrs.map((a) => (
              <tbody key={a.attribute}>
                <tr>
                  <td colSpan={5} className={kit.groupLabel} style={{ background: "#f8f7f2", paddingBlock: 7 }}>
                    {ATTR_LABEL[a.attribute] ?? a.attribute}
                  </td>
                </tr>
                {a.groups.map((g) => (
                  <tr key={g.group}>
                    <td>
                      {g.group}
                      {g.suppressed && <span className={kit.sub}>Too few students to judge</span>}
                    </td>
                    <td className={kit.num}>{g.n}</td>
                    <td className={kit.num}>{g.selected}</td>
                    <td className={kit.num}>{Math.round(g.rate * 100)}%</td>
                    <td className={kit.num}>{g.suppressed ? <span className={kit.muted}>–</span> : <Ratio v={g.impactRatio} />}</td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
      )}
    </section>
  );
}
