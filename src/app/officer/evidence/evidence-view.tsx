"use client";
// Uploaded certificates waiting for a mentor's check. Accepting attests the ticked skills, which can verify them.
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { api, errorText, useApi } from "@/components/api-client";
import { External } from "@/components/icons";
import { kit, SidePanel, Tabs } from "@/components/officer/kit";
import type { Attestation } from "@/components/officer/types";
import { skillName } from "@/components/student/labels";
import { fmtDate, Loader, Notice, PageHeader, ui } from "@/components/student/ui";

type Status = "pending" | "accepted" | "rejected";
const STATUS_LABEL: Record<Status, string> = { pending: "Waiting", accepted: "Accepted", rejected: "Rejected" };

export default function EvidenceView() {
  const [status, setStatus] = useState<Status>("pending");
  const q = useApi<Attestation[]>(`/api/officer/attestations?status=${status}`);
  const [openId, setOpenId] = useState<string | null>(useSearchParams().get("open"));
  const [done, setDone] = useState<string | null>(null);
  const open = q.data?.find((e) => e.id === openId) ?? null;

  return (
    <>
      <PageHeader
        title="Evidence checks"
        lede="Certificates and documents students uploaded themselves. Look at the file, then accept it for the skills it really shows. Accepted uploads count as mentor-checked evidence."
      />
      <div className={kit.toolbar}>
        <Tabs
          label="Status"
          value={status}
          onChange={(v) => {
            setStatus(v);
            setDone(null);
          }}
          options={(Object.keys(STATUS_LABEL) as Status[]).map((v) => ({ value: v, label: STATUS_LABEL[v], count: v === status ? q.data?.length : undefined }))}
        />
      </div>
      {done && (
        <div style={{ marginBottom: 14 }}>
          <Notice kind="success">{done}</Notice>
        </div>
      )}
      <Loader q={q} label="Loading uploads…">
        {(rows) =>
          rows.length === 0 ? (
            <div className={ui.empty}>
              <strong>{status === "pending" ? "Nothing to check" : `No ${STATUS_LABEL[status].toLowerCase()} uploads`}</strong>
              Uploads appear here when a student adds a certificate from their Evidence page.
            </div>
          ) : (
            <div className={kit.tableWrap}>
              <table className={kit.table}>
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Document</th>
                    <th>Skills claimed</th>
                    <th>{status === "pending" ? "Dated" : "Checked"}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((e) => (
                    <tr key={e.id} data-click aria-selected={e.id === openId} onClick={() => setOpenId(e.id)}>
                      <td>
                        <button type="button" className={kit.rowLink} onClick={() => setOpenId(e.id)}>
                          {e.students?.full_name ?? "Student"}
                        </button>
                        <span className={kit.sub}>{[e.students?.roll_no, e.students?.branch].filter(Boolean).join(", ")}</span>
                      </td>
                      <td>{e.title}</td>
                      <td>{(e.meta?.claimed_skills ?? []).map(skillName).join(", ") || "–"}</td>
                      <td className={kit.nowrap}>{fmtDate(status === "pending" ? e.observed_at : e.attested_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        }
      </Loader>

      <SidePanel open={!!open} onClose={() => setOpenId(null)} kicker={open?.students?.full_name ?? ""} title={open?.title ?? ""}>
        {open && (
          <EvidenceDetail
            key={open.id}
            e={open}
            onDone={(msg) => {
              setOpenId(null);
              setDone(msg);
              q.reload();
            }}
          />
        )}
      </SidePanel>
    </>
  );
}

function EvidenceDetail({ e, onDone }: { e: Attestation; onDone: (msg: string) => void }) {
  const claimed = e.meta?.claimed_skills ?? [];
  const [skills, setSkills] = useState<Set<string>>(new Set(claimed));
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pending = e.status === "pending_attestation";

  async function decide(decision: "accept" | "reject") {
    setBusy(decision);
    setError(null);
    try {
      const r = await api<{ skillsChanged: number }>(`/api/officer/attestations/${e.id}`, {
        method: "POST",
        body: { decision, skills: decision === "accept" ? [...skills] : undefined, note: note.trim() || undefined },
      });
      onDone(decision === "accept" ? `Accepted. ${r.skillsChanged} skill${r.skillsChanged === 1 ? "" : "s"} on the profile changed.` : "Rejected. The student has been told.");
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      {e.fileUrl ? (
        <a href={e.fileUrl} target="_blank" rel="noreferrer" className={`${ui.btn} ${ui.ghost}`} style={{ marginTop: 16 }}>
          Open the file <External size={14} />
        </a>
      ) : (
        <p className={kit.muted} style={{ marginTop: 16 }}>
          The file isn&apos;t available.
        </p>
      )}
      <dl className={kit.facts}>
        <dt>Student</dt>
        <dd>{[e.students?.full_name, e.students?.roll_no].filter(Boolean).join(", ")}</dd>
        <dt>Dated</dt>
        <dd>{fmtDate(e.observed_at)}</dd>
      </dl>

      <h3 className={kit.panelSub}>Skills it shows</h3>
      {claimed.length ? (
        <ul className={kit.pick}>
          {claimed.map((k) => (
            <li key={k} className={skills.has(k) ? undefined : kit.pickOff}>
              <label>
                <input
                  type="checkbox"
                  className={kit.check}
                  checked={skills.has(k)}
                  disabled={!pending}
                  onChange={() =>
                    setSkills((x) => {
                      const n = new Set(x);
                      if (n.has(k)) n.delete(k);
                      else n.add(k);
                      return n;
                    })
                  }
                />
                <span className={kit.pickName}>{skillName(k)}</span>
                <span />
              </label>
            </li>
          ))}
        </ul>
      ) : (
        <p className={kit.muted}>The student didn&apos;t name any skills.</p>
      )}

      {pending && (
        <div className={kit.decide}>
          <label className={ui.label} htmlFor="att-note">
            Note to the student <span className={kit.muted}>(optional)</span>
          </label>
          <textarea id="att-note" className={kit.textarea} value={note} onChange={(ev) => setNote(ev.target.value)} maxLength={1000} />
          {error && <Notice kind="alert">{error}</Notice>}
          <div className={kit.decideRow}>
            <button type="button" className={`${ui.btn} ${ui.primary}`} onClick={() => decide("accept")} disabled={!!busy || skills.size === 0}>
              {busy === "accept" ? "Saving…" : `Accept for ${skills.size} skill${skills.size === 1 ? "" : "s"}`}
            </button>
            <button type="button" className={`${ui.btn} ${ui.ghost} ${kit.danger}`} onClick={() => decide("reject")} disabled={!!busy}>
              {busy === "reject" ? "Saving…" : "Reject"}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
