"use client";
// One drive: funnel, applicants (stage moves, shortlist proposal, offers) and the eligibility rule (builder + versions).
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useState } from "react";
import { api, errorText, useApi } from "@/components/api-client";
import { DRIVE_STATUS, kit, ScoreBar, SidePanel, Tabs } from "@/components/officer/kit";
import { useStaff } from "@/components/officer/shell";
import type { Applicant, DriveDetail } from "@/components/officer/types";
import { skillName, STAGE_LABEL } from "@/components/student/labels";
import { fmtDate, fmtWeekday, Loader, Notice, StatePill, ui } from "@/components/student/ui";
import BatchFit from "@/components/officer/batch-fit";
import RulePanel from "./rule-panel";
import s from "./drive.module.css";

type Tab = "applicants" | "rule";
const STAGE_FILTERS = ["all", "applied", "shortlisted", "test", "interview", "offer", "rejected"] as const;
type StageFilter = (typeof STAGE_FILTERS)[number];

export default function DriveView() {
  const { id } = useParams<{ id: string }>();
  const q = useApi<DriveDetail>(`/api/officer/drives/${id}`);
  // A new drive lands on its rule (?tab=rule).
  const [tab, setTab] = useState<Tab>(useSearchParams().get("tab") === "rule" ? "rule" : "applicants");

  return (
    <>
      <Link href="/officer/drives" className={s.back}>
        All drives
      </Link>
      <Loader q={q} label="Loading the drive…">
        {(d) => (
          <>
            <DriveHeader d={d} onChange={q.reload} />
            <div className={kit.toolbar} style={{ marginTop: 28 }}>
              <Tabs
                label="Drive sections"
                value={tab}
                onChange={setTab}
                options={[
                  { value: "applicants", label: "Applicants", count: d.applicants.length },
                  { value: "rule", label: d.rule_versions.length ? `Eligibility rule, version ${d.rule_versions.find((r) => r.active)?.version ?? "–"}` : "Eligibility rule" },
                ]}
              />
            </div>
            {tab === "applicants" ? <Applicants d={d} onChange={q.reload} /> : <RulePanel d={d} onChange={q.reload} />}
          </>
        )}
      </Loader>
    </>
  );
}

/* ---------------- header: facts, status actions, funnel ---------------- */

function DriveHeader({ d, onChange }: { d: DriveDetail; onChange: () => void }) {
  const { canDecide } = useStaff();
  const [busy, setBusy] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const [fitOpen, setFitOpen] = useState(false);
  const [msg, setMsg] = useState<{ kind: "success" | "alert"; text: string } | null>(null);
  const openable = d.status === "draft" || d.status === "scheduled";
  const isOpen = d.status === "published" || d.status === "open";

  async function run(action: "publish" | "complete") {
    setBusy(action);
    setMsg(null);
    try {
      const r = await api<{ notified?: number }>(`/api/officer/drives/${d.id}/${action}`, { method: "POST" });
      setMsg({
        kind: "success",
        text: action === "publish" ? `The drive is open. ${r.notified ?? 0} eligible students were notified.` : "The drive is closed. No more applications or round changes.",
      });
      setClosing(false);
      onChange();
    } catch (e) {
      setMsg({ kind: "alert", text: errorText(e) });
    } finally {
      setBusy(null);
    }
  }

  const steps = [
    { label: "Eligible", n: d.counts.eligible, hint: "under the current rule" },
    { label: "Applied", n: d.counts.applied, hint: "not counting withdrawals" },
    { label: "Shortlisted", n: d.counts.shortlisted, hint: "reached a later round" },
    { label: "Offers", n: d.counts.offers, hint: "recorded" },
  ];

  return (
    <header className={s.header}>
      <div className={s.headTop}>
        <div>
          <p className={s.company}>
            {d.companies?.name ?? "Company"}
            {d.companies?.sector ? `, ${d.companies.sector}` : ""}
          </p>
          <h1 className={s.title}>{d.jds?.role ?? d.title}</h1>
          <p className={s.meta}>
            <span className={`${kit.status} ${kit[`status_${d.status}`] ?? ""}`}>{DRIVE_STATUS[d.status ?? ""] ?? d.status}</span>
            <span>{fmtWeekday(d.drive_date)}</span>
            {d.jds?.ctc_lpa ? <span>₹{d.jds.ctc_lpa} LPA</span> : null}
            {d.rounds?.length ? <span>{d.rounds.map((r) => r.name).join(", ")}</span> : null}
          </p>
          <p className={s.links}>
            {d.jds && (
              <button type="button" className={ui.textLink} onClick={() => setFitOpen(true)}>
                Who in the college fits this JD
              </button>
            )}
            {canDecide && d.counts.applied > 0 && (
              <Link href={`/officer/fairness?drive=${d.id}`} className={ui.textLink}>
                Fairness check
              </Link>
            )}
            {d.companies && (
              <Link href={`/officer/companies?open=${d.companies.id}`} className={ui.textLink}>
                About {d.companies.name}
              </Link>
            )}
          </p>
        </div>
        {canDecide && d.status !== "completed" && (
          <div className={s.headActions}>
            {openable && (
              <button
                type="button"
                className={`${ui.btn} ${ui.primary}`}
                onClick={() => run("publish")}
                disabled={!!busy || !d.active_rule_id}
                title={d.active_rule_id ? undefined : "Add an eligibility rule first"}
              >
                {busy === "publish" ? "Opening…" : "Open to students"}
              </button>
            )}
            {closing ? (
              <span className={s.confirm}>
                Close it for good?
                <button type="button" className={`${ui.btn} ${ui.primary} ${ui.small}`} onClick={() => run("complete")} disabled={!!busy}>
                  {busy === "complete" ? "Closing…" : "Close drive"}
                </button>
                <button type="button" className={`${ui.btn} ${ui.ghost} ${ui.small}`} onClick={() => setClosing(false)}>
                  Cancel
                </button>
              </span>
            ) : (
              (isOpen || d.status === "scheduled") && (
                <button type="button" className={`${ui.btn} ${ui.ghost}`} onClick={() => setClosing(true)}>
                  Close drive
                </button>
              )
            )}
          </div>
        )}
      </div>
      {openable && !d.active_rule_id && (
        <div style={{ marginTop: 16 }}>
          <Notice kind="info">Add an eligibility rule before opening the drive to students.</Notice>
        </div>
      )}
      {msg && (
        <div style={{ marginTop: 16 }}>
          <Notice kind={msg.kind}>{msg.text}</Notice>
        </div>
      )}
      <SidePanel open={fitOpen} onClose={() => setFitOpen(false)} kicker="Batch fit" title={d.jds?.role ?? d.title} wide>
        {fitOpen && d.jds && <BatchFit jdId={d.jds.id} />}
      </SidePanel>
      <ol className={s.funnel} aria-label="Funnel">
        {steps.map((st, i) => (
          <li key={st.label}>
            <span className={s.funnelN}>{st.n.toLocaleString("en-IN")}</span>
            <span className={s.funnelLabel}>{st.label}</span>
            <span className={s.funnelHint}>
              {i > 0 && steps[i - 1].n > 0 ? `${Math.round((st.n / steps[i - 1].n) * 100)}% of ${steps[i - 1].label.toLowerCase()}` : st.hint}
            </span>
          </li>
        ))}
      </ol>
    </header>
  );
}

/* ---------------- applicants ---------------- */

function Applicants({ d, onChange }: { d: DriveDetail; onChange: () => void }) {
  const { canDecide } = useStaff();
  const [filter, setFilter] = useState<StageFilter>("all");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ kind: "success" | "alert" | "info"; text: React.ReactNode } | null>(null);
  const active = d.applicants.filter((a) => a.stage !== "withdrawn");
  const count = (f: StageFilter) => (f === "all" ? active.length : d.applicants.filter((a) => a.stage === f).length);
  const rows = filter === "all" ? active : d.applicants.filter((a) => a.stage === filter);
  const closed = d.status === "completed";
  const movable = (a: Applicant) => !["offer", "withdrawn"].includes(a.stage);
  const pick = rows.filter(movable);
  const allPicked = pick.length > 0 && pick.every((a) => selected.has(a.application_id));
  const waiting = d.applicants.filter((a) => a.stage === "applied").length;
  const open = d.applicants.find((a) => a.application_id === openId) ?? null;

  async function move(stage: "test" | "interview" | "rejected") {
    setBusy(stage);
    setMsg(null);
    try {
      const r = await api<{ updated: number }>(`/api/officer/drives/${d.id}/stage`, { method: "POST", body: { application_ids: [...selected], stage } });
      setMsg({ kind: "success", text: `${r.updated} student${r.updated === 1 ? "" : "s"} moved to ${STAGE_LABEL[stage].toLowerCase()} and notified.` });
      setSelected(new Set());
      onChange();
    } catch (e) {
      setMsg({ kind: "alert", text: errorText(e) });
    } finally {
      setBusy(null);
    }
  }

  async function propose() {
    setBusy("propose");
    setMsg(null);
    try {
      const r = await api<{ proposed: number; applicants: number }>(`/api/officer/drives/${d.id}/propose-shortlist`, { method: "POST", body: {} });
      setMsg({
        kind: "success",
        text: (
          <>
            The shortlisting agent ranked {r.applicants} applicants and proposed {r.proposed}. Nothing changes until you approve it in{" "}
            <Link href="/officer/approvals" className={ui.textLink}>
              Approvals
            </Link>
            .
          </>
        ),
      });
    } catch (e) {
      setMsg({ kind: "alert", text: errorText(e) });
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <div className={kit.toolbar}>
        <div className={s.stageFilter} role="group" aria-label="Filter by stage">
          {STAGE_FILTERS.map((f) => (
            <button key={f} type="button" className={f === filter ? s.chipOn : s.chip} onClick={() => setFilter(f)} aria-pressed={f === filter}>
              {f === "all" ? "All" : STAGE_LABEL[f]} <span>{count(f)}</span>
            </button>
          ))}
        </div>
        {canDecide && !closed && waiting > 0 && (
          <button type="button" className={`${ui.btn} ${ui.gold}`} onClick={propose} disabled={!!busy || !d.jds} title={d.jds ? undefined : "This drive has no job description to rank against"}>
            {busy === "propose" ? "Ranking…" : `Propose a shortlist from ${waiting} applied`}
          </button>
        )}
      </div>
      {msg && (
        <div style={{ marginBottom: 14 }}>
          <Notice kind={msg.kind}>{msg.text}</Notice>
        </div>
      )}

      {rows.length === 0 ? (
        <div className={ui.empty}>
          <strong>{d.applicants.length ? "Nobody at this stage" : "No applications yet"}</strong>
          {d.applicants.length ? "Pick another stage above." : "Eligible students can apply once the drive is open."}
        </div>
      ) : (
        <div className={kit.tableWrap}>
          <table className={kit.table}>
            <thead>
              <tr>
                {canDecide && !closed && (
                  <th style={{ width: 40 }}>
                    <input
                      type="checkbox"
                      className={kit.check}
                      aria-label="Select all shown"
                      checked={allPicked}
                      onChange={() => setSelected(allPicked ? new Set() : new Set(pick.map((a) => a.application_id)))}
                    />
                  </th>
                )}
                <th>Student</th>
                <th>Match</th>
                <th>Eligibility</th>
                <th>Stage</th>
                <th>Applied</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.application_id} data-click aria-selected={selected.has(a.application_id)} onClick={() => setOpenId(a.application_id)}>
                  {canDecide && !closed && (
                    <td onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        className={kit.check}
                        aria-label={`Select ${a.student?.full_name ?? "student"}`}
                        disabled={!movable(a)}
                        checked={selected.has(a.application_id)}
                        onChange={() =>
                          setSelected((x) => {
                            const n = new Set(x);
                            if (n.has(a.application_id)) n.delete(a.application_id);
                            else n.add(a.application_id);
                            return n;
                          })
                        }
                      />
                    </td>
                  )}
                  <td>
                    <button type="button" className={kit.rowLink} onClick={() => setOpenId(a.application_id)}>
                      {a.student?.full_name ?? "Student"}
                    </button>
                    <span className={kit.sub}>{[a.student?.roll_no, a.student?.branch, a.student?.cgpa ? `CGPA ${a.student.cgpa}` : null].filter(Boolean).join(", ")}</span>
                  </td>
                  <td>
                    <ScoreBar score={a.match?.score} />
                  </td>
                  <td>{a.eligibility ? <StatePill state={a.eligibility.eligible ? "eligible" : "ineligible"} /> : <span className={kit.muted}>Not checked</span>}</td>
                  <td className={kit.nowrap}>
                    <span className={`${s.stage} ${s[`stage_${a.stage}`] ?? ""}`}>{STAGE_LABEL[a.stage] ?? a.stage}</span>
                    {a.offer?.ctc_lpa ? <span className={kit.sub}>₹{a.offer.ctc_lpa} LPA</span> : null}
                  </td>
                  <td className={kit.nowrap}>{fmtDate(a.applied_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selected.size > 0 && (
        <div className={kit.bulk} role="region" aria-label="Selected students">
          <strong>{selected.size} selected</strong>
          <button type="button" className={kit.bulkBtn} onClick={() => move("test")} disabled={!!busy}>
            Move to test
          </button>
          <button type="button" className={kit.bulkBtn} onClick={() => move("interview")} disabled={!!busy}>
            Move to interview
          </button>
          <button type="button" className={kit.bulkBtn} onClick={() => move("rejected")} disabled={!!busy}>
            Not selected
          </button>
          <button type="button" className={kit.bulkBtn} onClick={() => setSelected(new Set())} disabled={!!busy}>
            Clear
          </button>
        </div>
      )}
      <p className={s.footnote}>Shortlisting goes through an AI proposal you approve. Later rounds and offers are moved by hand here, and every move is logged.</p>

      <SidePanel open={!!open} onClose={() => setOpenId(null)} kicker={open ? STAGE_LABEL[open.stage] ?? open.stage : ""} title={open?.student?.full_name ?? "Student"}>
        {open && <ApplicantDetail key={open.application_id} a={open} driveOpen={!closed} canDecide={canDecide} onChange={onChange} />}
      </SidePanel>
    </>
  );
}

function ApplicantDetail({ a, driveOpen, canDecide, onChange }: { a: Applicant; driveOpen: boolean; canDecide: boolean; onChange: () => void }) {
  const [ctc, setCtc] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "success" | "alert"; text: string } | null>(null);
  const canOffer = canDecide && driveOpen && !a.offer && !["withdrawn", "rejected", "offer"].includes(a.stage);

  async function offer(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await api(`/api/officer/applications/${a.application_id}/offer`, { method: "POST", body: { ctc_lpa: Number(ctc) } });
      setMsg({ kind: "success", text: `Offer of ₹${ctc} LPA recorded. ${a.student?.full_name ?? "The student"} has been told.` });
      onChange();
    } catch (err) {
      setMsg({ kind: "alert", text: errorText(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <dl className={kit.facts}>
        <dt>Roll number</dt>
        <dd>{a.student?.roll_no ?? "–"}</dd>
        <dt>Branch and batch</dt>
        <dd>{[a.student?.branch, a.student?.batch].filter(Boolean).join(", ") || "–"}</dd>
        <dt>CGPA</dt>
        <dd>{a.student?.cgpa ?? "–"}</dd>
        <dt>Applied</dt>
        <dd>{fmtDate(a.applied_at)}</dd>
      </dl>

      <h3 className={kit.panelSub}>Match with the job description</h3>
      {a.match ? (
        <>
          <ScoreBar score={a.match.score} />
          <p className={kit.lead} style={{ fontSize: 14.5 }}>
            {a.match.explanation}
          </p>
          {(a.match.missing.length > 0 || a.match.unproven.length > 0) && (
            <ul className={s.skillChips}>
              {a.match.unproven.map((k) => (
                <li key={k} className={s.chipClaimed}>
                  {skillName(k)}: claimed, not proven
                </li>
              ))}
              {a.match.missing.map((k) => (
                <li key={k} className={s.chipMissing}>
                  {skillName(k)}: missing
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <p className={kit.muted}>This drive has no job description to match against.</p>
      )}

      <h3 className={kit.panelSub}>Eligibility</h3>
      {a.eligibility ? (
        a.eligibility.eligible ? (
          <p>
            <StatePill state="eligible" /> <span className={kit.muted}>under rule version {a.eligibility.rule_version}</span>
          </p>
        ) : (
          <ul className={kit.reasons}>
            {a.eligibility.reasons.map((r) => (
              <li key={r} className={kit.bad}>
                {r}
              </li>
            ))}
          </ul>
        )
      ) : (
        <p className={kit.muted}>Not checked against the rule yet.</p>
      )}

      <h3 className={kit.panelSub}>Offer</h3>
      {a.offer ? (
        <p>
          ₹{a.offer.ctc_lpa} LPA,{" "}
          {a.offer.accepted === true ? "accepted by the student" : a.offer.accepted === false ? "declined by the student" : "waiting for the student's answer"}.
        </p>
      ) : canOffer ? (
        <form className={s.offerForm} onSubmit={offer}>
          <label className={ui.label} htmlFor="ctc">
            Package (₹ LPA)
          </label>
          <div className={ui.row}>
            <input id="ctc" className={ui.input} style={{ width: 140 }} type="number" min="0.5" max="200" step="0.1" value={ctc} onChange={(e) => setCtc(e.target.value)} required />
            <button type="submit" className={`${ui.btn} ${ui.primary}`} disabled={busy || !ctc}>
              {busy ? "Saving…" : "Record offer"}
            </button>
          </div>
          <p className={ui.hint}>The student is notified and can accept or decline from their Drives page.</p>
        </form>
      ) : (
        <p className={kit.muted}>{a.stage === "rejected" ? "Not selected in this drive." : a.stage === "withdrawn" ? "The student withdrew." : "No offer yet."}</p>
      )}
      {msg && (
        <div style={{ marginTop: 12 }}>
          <Notice kind={msg.kind}>{msg.text}</Notice>
        </div>
      )}
    </>
  );
}
