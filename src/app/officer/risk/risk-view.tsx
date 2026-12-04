"use client";
// At-risk students: the risk agent scores a batch's unplaced students, then proposes a list in Approvals.
// Nobody is told anything until an officer approves that list. Each student shows the model's plain-language reasons.
import Link from "next/link";
import { useState } from "react";
import { api, errorText, useApi } from "@/components/api-client";
import { kit, SidePanel, Tabs } from "@/components/officer/kit";
import { useStaff } from "@/components/officer/shell";
import StudentInsight from "@/components/officer/student-insight";
import type { RiskModel, RiskOverview, RiskStudent } from "@/components/officer/types";
import { fmtDate, Loader, Notice, PageHeader, ui } from "@/components/student/ui";
import x from "@/components/officer/insights.module.css";

const thisBatch = () => (new Date().getUTCMonth() >= 6 ? new Date().getUTCFullYear() + 1 : new Date().getUTCFullYear());
const pct = (v: number) => `${Math.round(v * 100)}%`;
type Band = "all" | "High" | "Medium" | "Low";
const BAND_LABEL = { High: "High risk", Medium: "Some risk", Low: "On track" } as const;

const FEATURE_LABEL: Record<string, string> = {
  cgpa: "CGPA",
  active_backlogs: "Active backlogs",
  verified_coverage: "Verified skills for their target role",
  mock_avg: "Mock drive average",
  mock_trend: "Mock drive trend",
  path_completion: "Learning path progress",
  days_since_evidence: "Days since new proof of skills",
  shortlist_rate: "How often they get shortlisted",
};

export default function RiskView() {
  const { canDecide } = useStaff();
  const final = thisBatch();
  const [batch, setBatch] = useState(final);
  const q = useApi<RiskOverview>(`/api/officer/risk?batch=${batch}`);
  const [band, setBand] = useState<Band>("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const [modelOpen, setModelOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "success" | "alert"; text: React.ReactNode } | null>(null);

  async function run() {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<{ approval: { id: string }; scored: number; bands: { High: number } }>("/api/officer/risk/run", { method: "POST", body: { batch } });
      setMsg({
        kind: "success",
        text: (
          <>
            Scored {r.scored} unplaced students. {r.bands.High} {r.bands.High === 1 ? "is" : "are"} high risk. The list is waiting for you in{" "}
            <Link href={`/officer/approvals?open=${r.approval.id}`} className={ui.textLink}>
              Approvals
            </Link>
            ; nobody is told until you approve it.
          </>
        ),
      });
      q.reload();
    } catch (e) {
      setMsg({ kind: "alert", text: errorText(e) });
    } finally {
      setBusy(false);
    }
  }

  const open = q.data?.students.find((s) => s.student_id === openId) ?? null;

  return (
    <>
      <PageHeader
        title="At-risk students"
        lede="A transparent model estimates each unplaced student's chance of being placed and says why. Use it to decide who gets a mentor first, not to judge anyone."
        actions={
          <button type="button" className={`${ui.btn} ${ui.ghost}`} onClick={() => setModelOpen(true)}>
            How the model works
          </button>
        }
      />
      <div className={kit.toolbar}>
        <div className={kit.filters}>
          <select className={kit.select} aria-label="Batch" value={batch} onChange={(e) => setBatch(Number(e.target.value))}>
            {[final + 1, final, final - 1].map((b) => (
              <option key={b} value={b}>
                {b} batch
              </option>
            ))}
          </select>
          {canDecide && (
            <button type="button" className={`${ui.btn} ${ui.primary}`} onClick={run} disabled={busy}>
              {busy ? "Scoring…" : q.data?.students.length ? "Score the batch again" : `Score the ${batch} batch`}
            </button>
          )}
        </div>
      </div>
      {msg && (
        <div style={{ marginBottom: 16 }}>
          <Notice kind={msg.kind}>{msg.text}</Notice>
        </div>
      )}

      <Loader q={q} label="Loading scores…">
        {(r) =>
          r.students.length === 0 ? (
            <div className={ui.empty}>
              <strong>The {batch} batch hasn&apos;t been scored yet</strong>
              Scoring looks at CGPA, backlogs, verified skills, mock drives, learning path progress and shortlists for every unplaced student.
              {canDecide ? " The result comes to Approvals as a proposed list." : " An officer can run it."}
            </div>
          ) : (
            <>
              <div className={x.forecast}>
                <div className={kit.card}>
                  <p className={x.summary} style={{ margin: 0 }}>
                    The model expects about <strong>{pct(r.forecast)}</strong> of the {r.students.length} scored students to be placed, likely between{" "}
                    {pct(r.interval[0])} and {pct(r.interval[1])}.
                  </p>
                  <span className={x.bands} aria-hidden="true">
                    <span className={x.bandHigh} style={{ flexGrow: r.bands.High }} />
                    <span className={x.bandMedium} style={{ flexGrow: r.bands.Medium }} />
                    <span className={x.bandLow} style={{ flexGrow: r.bands.Low }} />
                  </span>
                </div>
                <div className={kit.card}>
                  <p className={kit.groupLabel}>What to do next</p>
                  <p style={{ fontSize: 14.5, lineHeight: 1.55 }}>
                    Approve the high-risk list in Approvals to flag them for mentoring. Open a student to take them on as their mentor, and check{" "}
                    <Link href="/officer/market" className={ui.textLink}>
                      Skill gaps
                    </Link>{" "}
                    for a workshop that would help many of them at once.
                  </p>
                </div>
              </div>
              <div className={kit.toolbar}>
                <Tabs
                  label="Risk band"
                  value={band}
                  onChange={setBand}
                  options={[
                    { value: "all", label: "All", count: r.students.length },
                    { value: "High", label: BAND_LABEL.High, count: r.bands.High },
                    { value: "Medium", label: BAND_LABEL.Medium, count: r.bands.Medium },
                    { value: "Low", label: BAND_LABEL.Low, count: r.bands.Low },
                  ]}
                />
              </div>
              <div className={kit.tableWrap}>
                <table className={kit.table}>
                  <thead>
                    <tr>
                      <th>Student</th>
                      <th>Band</th>
                      <th className={kit.num}>Chance of placement</th>
                      <th>Main reason</th>
                      <th>Flagged</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.students
                      .filter((s) => band === "all" || s.band === band)
                      .map((s) => (
                        <tr key={s.student_id} data-click aria-selected={s.student_id === openId} onClick={() => setOpenId(s.student_id)}>
                          <td>
                            <button type="button" className={kit.rowLink} onClick={() => setOpenId(s.student_id)}>
                              {s.student.full_name}
                            </button>
                            <span className={kit.sub}>{[s.student.roll_no, s.student.branch].filter(Boolean).join(", ")}</span>
                          </td>
                          <td>
                            <BandPill band={s.band} />
                          </td>
                          <td className={kit.num}>{pct(s.prob_placed)}</td>
                          <td>
                            <span className={kit.clamp}>{s.reasons[0] ?? "–"}</span>
                          </td>
                          <td className={kit.nowrap}>{s.notified_at ? fmtDate(s.notified_at) : <span className={kit.muted}>Not yet</span>}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
              <p className={kit.note}>{r.model.note}</p>
            </>
          )
        }
      </Loader>

      <SidePanel open={!!open} onClose={() => setOpenId(null)} kicker={open ? [open.student.roll_no, open.student.branch, open.student.batch].filter(Boolean).join(", ") : ""} title={open?.student.full_name ?? ""} wide>
        {open && <RiskDetail key={open.student_id} s={open} />}
      </SidePanel>
      <SidePanel open={modelOpen} onClose={() => setModelOpen(false)} kicker="Risk model" title="How the model works" wide>
        {modelOpen && <ModelCard />}
      </SidePanel>
    </>
  );
}

function BandPill({ band }: { band: RiskStudent["band"] }) {
  return <span className={`${x.bandPill} ${x[`pill${band}`]}`}>{BAND_LABEL[band]}</span>;
}

function RiskDetail({ s }: { s: RiskStudent }) {
  return (
    <>
      <p style={{ marginTop: 14 }}>
        <BandPill band={s.band} /> <span className={kit.muted}>{pct(s.prob_placed)} chance of placement, scored {fmtDate(s.created_at)}</span>
      </p>
      <h3 className={kit.panelSub}>Why</h3>
      <ul className={kit.reasons}>
        {s.reasons.length ? s.reasons.map((r) => <li key={r}>{r}</li>) : <li>Nothing is pulling this student&apos;s chances down.</li>}
      </ul>
      {s.notified_at && <p className={kit.note}>Flagged for mentoring on {fmtDate(s.notified_at)} after an officer approved the list.</p>}
      <StudentInsight studentId={s.student_id} />
    </>
  );
}

function ModelCard() {
  const q = useApi<RiskModel>("/api/officer/risk/model");
  return (
    <Loader q={q} label="Loading the model card…">
      {(m) => (
        <>
          <p className={kit.lead}>
            A logistic regression: each factor below pushes a student&apos;s chance up or down by a fixed amount, so every score can be explained. Gender,
            category and other protected details are never used.
          </p>
          <h3 className={kit.panelSub}>What it looks at</h3>
          <div className={kit.tableWrap}>
            <table className={kit.table}>
              <thead>
                <tr>
                  <th>Factor</th>
                  <th>Effect on the chance of placement</th>
                </tr>
              </thead>
              <tbody>
                {m.features.map((f, i) => [f, i] as const).sort((a, b) => Math.abs(m.coef[b[1]]) - Math.abs(m.coef[a[1]])).map(([f, i]) => (
                  <tr key={f}>
                    <td>{FEATURE_LABEL[f] ?? f}</td>
                    <td>
                      {m.coef[i] > 0 ? "Higher helps" : "Higher hurts"}
                      <span className={kit.sub}>{Math.abs(m.coef[i]) >= 0.25 ? "strong effect" : Math.abs(m.coef[i]) >= 0.12 ? "moderate effect" : "small effect"}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3 className={kit.panelSub}>How well it does on students it hadn&apos;t seen</h3>
          <dl className={kit.facts} style={{ marginTop: 0 }}>
            <dt>Ranks a placed student above an unplaced one</dt>
            <dd>{pct(m.metrics.auc)} of the time</dd>
            <dt>Right placed or not</dt>
            <dd>{pct(m.metrics.accuracy)}</dd>
            <dt>Tested on</dt>
            <dd>{m.metrics.testRows.toLocaleString("en-IN")} students</dd>
          </dl>
          <h3 className={kit.panelSub}>Does a predicted 70% mean 70%?</h3>
          <div className={kit.tableWrap}>
            <table className={kit.table}>
              <thead>
                <tr>
                  <th>Predicted</th>
                  <th className={kit.num}>Students</th>
                  <th className={kit.num}>Model said</th>
                  <th className={kit.num}>Actually placed</th>
                </tr>
              </thead>
              <tbody>
                {m.metrics.calibration.map((c) => (
                  <tr key={c.bin}>
                    <td>{c.bin.split("-").map((v) => `${Math.round(Number(v) * 100)}`).join("–")}%</td>
                    <td className={kit.num}>{c.n}</td>
                    <td className={kit.num}>{pct(c.predicted)}</td>
                    <td className={kit.num}>{pct(c.observed)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={kit.note}>
            Version {m.version}, trained {fmtDate(m.trainedAt)}. {m.note}
          </p>
        </>
      )}
    </Loader>
  );
}
