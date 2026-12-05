"use client";
import { useState } from "react";
import { api, errorText, useApi } from "@/components/api-client";
import { Check } from "@/components/icons";
import { STAGE_LABEL, STAGES } from "@/components/student/labels";
import { useMe } from "@/components/student/shell";
import type { Drive } from "@/components/student/types";
import { fmtDate, fmtDayMonth, fmtWeekday, Loader, Notice, PageHeader, StatePill, ui, useDialog } from "@/components/student/ui";
import s from "./drives.module.css";

const APPEAL_WORD: Record<string, string> = { pending: "under review", approved: "approved", rejected: "turned down", overridden: "overridden" };

export default function DrivesView() {
  const { reloadMe } = useMe();
  const q = useApi<Drive[]>("/api/students/me/drives");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<Record<string, { kind: "alert" | "success"; text: string }>>({});
  const [appealFor, setAppealFor] = useState<Drive | null>(null);
  const [reason, setReason] = useState("");
  const [appealError, setAppealError] = useState<string | null>(null);
  const appealDialog = useDialog();

  async function act(d: Drive, key: string, path: string, body: unknown, done: string) {
    setBusy(`${d.id}:${key}`);
    setMsg((m) => ({ ...m, [d.id]: undefined! }));
    try {
      await api(path, { method: "POST", body });
      setMsg((m) => ({ ...m, [d.id]: { kind: "success", text: done } }));
      q.reload();
      reloadMe();
    } catch (e) {
      setMsg((m) => ({ ...m, [d.id]: { kind: "alert", text: errorText(e) } }));
    } finally {
      setBusy(null);
    }
  }

  function openAppeal(d: Drive) {
    setAppealFor(d);
    setReason("");
    setAppealError(null);
    appealDialog.current?.showModal();
  }

  async function submitAppeal(e: React.FormEvent) {
    e.preventDefault();
    if (!appealFor?.decision) return;
    if (reason.trim().length < 10) {
      setAppealError("Explain your appeal in at least 10 characters.");
      return;
    }
    setBusy("appeal");
    setAppealError(null);
    try {
      await api("/api/students/me/appeals", { method: "POST", body: { decision_id: appealFor.decision.id, reason: reason.trim() } });
      appealDialog.current?.close();
      setMsg((m) => ({ ...m, [appealFor.id]: { kind: "success", text: "Appeal sent. Your T&P officer has been notified." } }));
      q.reload();
    } catch (err) {
      setAppealError(errorText(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <PageHeader
        title="Drives"
        lede={
          q.data
            ? `${q.data.length} upcoming drive${q.data.length === 1 ? "" : "s"} at your college. You're eligible for ${q.data.filter((d) => d.decision?.eligible).length}. Every decision shows the rule version it was checked against.`
            : "Upcoming drives at your college, with your eligibility for each."
        }
      />

      <Loader q={q} label="Loading drives…">
        {(drives) =>
          drives.length === 0 ? (
            <div className={ui.empty}>
              <strong>No upcoming drives</strong>
              When your placement cell publishes a drive, it shows up here with your eligibility.
            </div>
          ) : (
            <ul className={s.list}>
              {drives.map((d) => {
                const dec = d.decision;
                const app = d.application;
                const open = d.status === "published";
                const day = d.driveDate ? fmtDayMonth(d.driveDate).split(" ") : null;
                const pill = !dec ? null : dec.eligible ? "eligible" : dec.appeal?.status === "pending" ? "pending" : "ineligible";
                return (
                  <li key={d.id} className={s.card}>
                    <div className={s.date} aria-hidden="true">
                      <span>{day?.[0] ?? "–"}</span>
                      <span>{day?.[1] ?? "TBA"}</span>
                    </div>

                    <div className={s.body}>
                      <div className={s.top}>
                        <div>
                          <h2 className={s.company}>{d.company?.name ?? d.title}</h2>
                          <p className={s.meta}>
                            {[d.jd?.role ?? d.title, d.jd?.ctc_lpa ? `₹${d.jd.ctc_lpa} LPA` : null, fmtWeekday(d.driveDate)].filter(Boolean).join(" · ")}
                          </p>
                        </div>
                        {pill ? <StatePill state={pill} /> : <StatePill state="missing" label="Not checked yet" />}
                      </div>

                      {d.rounds && d.rounds.length > 0 && <p className={s.rounds}>Rounds: {d.rounds.map((r) => r.name).join(", ")}</p>}
                      {msg[d.id] && (
                        <div className={s.msg}>
                          <Notice kind={msg[d.id].kind}>{msg[d.id].text}</Notice>
                        </div>
                      )}

                      {!dec && <p className={s.ruleMeta}>Your placement cell hasn&apos;t run the eligibility check for this drive yet.</p>}

                      {dec && !dec.eligible && (
                        <div className={s.reason}>
                          <p className={s.reasonHead}>Why you&apos;re not eligible</p>
                          <ul>
                            {dec.reasons.map((r) => (
                              <li key={r}>{r}</li>
                            ))}
                          </ul>
                          <p className={s.ruleMeta}>
                            Checked against rule v{dec.ruleVersion} on {fmtDate(dec.decidedAt)}.
                          </p>
                          {dec.appeal && (
                            <p className={s.appealNote}>
                              Your appeal from {fmtDate(dec.appeal.created_at)} is {APPEAL_WORD[dec.appeal.status] ?? dec.appeal.status}.
                              {dec.appeal.comment ? ` Officer's note: ${dec.appeal.comment}` : ""}
                            </p>
                          )}
                          {dec.appeal?.status !== "pending" && (
                            <button type="button" className={`${ui.btn} ${ui.ghost}`} onClick={() => openAppeal(d)}>
                              {dec.appeal ? "Appeal again" : "Appeal this decision"}
                            </button>
                          )}
                        </div>
                      )}

                      {dec?.eligible && dec.viaOverride && (
                        <p className={s.override}>
                          {dec.overrideSource === "exception" ? "Eligible through an exception from the placement office" : "Eligible after your appeal was approved"}
                          {dec.overrideComment ? `: ${dec.overrideComment}` : "."}
                        </p>
                      )}

                      {dec?.eligible && (!app || app.stage === "withdrawn") && (
                        <div className={s.applyRow}>
                          <p className={s.ruleMeta}>
                            {app?.stage === "withdrawn"
                              ? "You withdrew from this drive. You can apply again while it's open."
                              : open
                                ? `You meet every check in rule v${dec.ruleVersion}.`
                                : "Applications open when the placement cell publishes this drive."}
                          </p>
                          <button
                            type="button"
                            className={`${ui.btn} ${ui.primary}`}
                            disabled={!open || busy === `${d.id}:apply`}
                            onClick={() => act(d, "apply", `/api/students/me/drives/${d.id}/apply`, undefined, "Applied. Track your progress below.")}
                          >
                            {busy === `${d.id}:apply` ? "Applying…" : app?.stage === "withdrawn" ? "Apply again" : "Apply"}
                          </button>
                        </div>
                      )}

                      {app && app.stage !== "withdrawn" && <StageTracker app={app} />}

                      {app?.stage === "applied" && (
                        <div className={s.secondary}>
                          <button
                            type="button"
                            className={ui.textLink}
                            disabled={busy === `${d.id}:withdraw`}
                            onClick={() => act(d, "withdraw", `/api/students/me/drives/${d.id}/withdraw`, undefined, "You've withdrawn from this drive.")}
                          >
                            Withdraw application
                          </button>
                        </div>
                      )}

                      {app?.offer && (
                        <div className={s.offer}>
                          <p className={s.offerHead}>
                            Offer: ₹{app.offer.ctc_lpa} LPA
                            {app.offer.accepted === true && " · accepted"}
                            {app.offer.accepted === false && " · declined"}
                          </p>
                          {app.offer.accepted === null && (
                            <div className={ui.row}>
                              <button
                                type="button"
                                className={`${ui.btn} ${ui.gold}`}
                                disabled={!!busy}
                                onClick={() =>
                                  act(d, "accept", `/api/students/me/offers/${app.offer!.id}/respond`, { accept: true }, "Offer accepted. Congratulations!")
                                }
                              >
                                Accept offer
                              </button>
                              <button
                                type="button"
                                className={`${ui.btn} ${ui.ghost}`}
                                disabled={!!busy}
                                onClick={() => act(d, "decline", `/api/students/me/offers/${app.offer!.id}/respond`, { accept: false }, "Offer declined.")}
                              >
                                Decline
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )
        }
      </Loader>

      <dialog ref={appealDialog} className={ui.modal} aria-labelledby="appeal-title">
        <form onSubmit={submitAppeal} className={ui.modalBody}>
          <h2 id="appeal-title" className={ui.modalTitle}>
            Appeal this decision
          </h2>
          {appealFor?.decision && (
            <p className={ui.hint}>
              {appealFor.company?.name ?? appealFor.title}: {appealFor.decision.reasons.join("; ")}. A T&amp;P
              officer reviews your appeal and can override the decision.
            </p>
          )}
          {appealError && <Notice kind="alert">{appealError}</Notice>}
          <div className={ui.field}>
            <label className={ui.label} htmlFor="appeal-reason">
              What should the officer know?
            </label>
            <textarea
              id="appeal-reason"
              className={ui.input}
              rows={4}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="For example, my revised semester 6 marksheet raises my CGPA."
            />
          </div>
          <div className={ui.modalActions}>
            <button type="button" className={`${ui.btn} ${ui.ghost}`} onClick={() => appealDialog.current?.close()}>
              Cancel
            </button>
            <button type="submit" className={`${ui.btn} ${ui.primary}`} disabled={busy === "appeal"}>
              {busy === "appeal" ? "Sending…" : "Send appeal"}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}

function StageTracker({ app }: { app: NonNullable<Drive["application"]> }) {
  if (app.stage === "rejected") {
    return <p className={s.rejected}>Not selected this time. You can still prepare for the next drive with a mock drive.</p>;
  }
  const current = STAGES.indexOf(app.stage as (typeof STAGES)[number]);
  const when = new Map((app.stage_history ?? []).map((h) => [h.stage, h.at]));
  return (
    <ol className={s.stages} aria-label="Application progress">
      {STAGES.map((st, i) => {
        const state = i < current ? "done" : i === current ? "current" : "todo";
        return (
          <li key={st} className={s[state]} aria-current={state === "current" ? "step" : undefined}>
            <span className={s.stageDot} aria-hidden="true">
              {state === "done" && <Check size={12} />}
            </span>
            {STAGE_LABEL[st]}
            {state !== "todo" && when.get(st) && <span className={s.stageAt}>{fmtDayMonth(when.get(st)!)}</span>}
          </li>
        );
      })}
    </ol>
  );
}
