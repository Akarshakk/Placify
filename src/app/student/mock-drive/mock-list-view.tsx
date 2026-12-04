"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, errorText, useApi } from "@/components/api-client";
import { ROLES, roleName, skillName } from "@/components/student/labels";
import { useMe } from "@/components/student/shell";
import type { MockSummary } from "@/components/student/types";
import { fmtDate, Loader, Notice, PageHeader, ui } from "@/components/student/ui";
import s from "./mock.module.css";

const total = (m: MockSummary) => (m.aptitude_score ?? 0) + (m.coding_score ?? 0) + (m.interview_score ?? 0);
const max = (m: MockSummary) => (m.aptitude_max ?? 0) + (m.coding_max ?? 0) + (m.interview_max ?? 0);

export default function MockListView() {
  const { me } = useMe();
  const router = useRouter();
  const q = useApi<MockSummary[]>("/api/students/me/mock");
  const [role, setRole] = useState(me.student?.target_role ?? "sde");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ attempt: { id: string } }>("/api/students/me/mock/start", { method: "POST", body: { role } });
      router.push(`/student/mock-drive/${r.attempt.id}`);
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  const inProgress = q.data?.filter((m) => m.status === "in_progress") ?? [];

  return (
    <>
      <PageHeader
        title="Mock drive"
        lede="A full practice drive for one role: an aptitude test, a machine test and an interview, graded on the server. The report shows where you lost marks."
      />

      <section className={`${ui.panel} ${s.startPanel}`} aria-labelledby="start-title">
        <div>
          <h2 id="start-title" className={ui.panelTitle}>
            Start a new mock drive
          </h2>
          <ul className={s.roundsInfo}>
            <li>
              <strong>Aptitude</strong> 30 questions, 30 minutes
            </li>
            <li>
              <strong>Machine test</strong> 2 coding problems, 60 minutes
            </li>
            <li>
              <strong>Interview</strong> 5 written answers, graded against a rubric
            </li>
          </ul>
        </div>
        <div className={s.startForm}>
          <div className={ui.field}>
            <label className={ui.label} htmlFor="mock-role">
              Role
            </label>
            <select id="mock-role" className={ui.input} value={role} onChange={(e) => setRole(e.target.value)}>
              {ROLES.map((r) => (
                <option key={r.slug} value={r.slug}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>
          <button type="button" className={`${ui.btn} ${ui.primary}`} onClick={start} disabled={busy}>
            {busy ? "Drawing questions…" : "Start mock drive"}
          </button>
          {error && <Notice kind="alert">{error}</Notice>}
        </div>
      </section>

      {inProgress.length > 0 && (
        <p className={`${ui.info} ${s.gap}`}>
          You have {inProgress.length === 1 ? "a mock drive" : `${inProgress.length} mock drives`} in progress.{" "}
          <Link href={`/student/mock-drive/${inProgress[0].id}`} className={ui.textLink}>
            Continue
          </Link>
        </p>
      )}

      <h2 className={s.sectionTitle}>Your attempts</h2>
      <Loader q={q} label="Loading attempts…">
        {(list) =>
          list.length === 0 ? (
            <div className={ui.empty}>
              <strong>No attempts yet</strong>
              Your first mock drive sets a baseline. Later ones avoid the questions you&apos;ve already seen.
            </div>
          ) : (
            <ul className={s.attempts}>
              {list.map((m) => (
                <li key={m.id}>
                  <Link href={`/student/mock-drive/${m.id}`} className={s.attempt}>
                    <span className={s.attemptRole}>
                      {roleName(m.role)}
                      <span>{m.status === "completed" ? fmtDate(m.completed_at) : `Started ${fmtDate(m.started_at)}`}</span>
                    </span>
                    {m.status === "completed" ? (
                      <>
                        <span className={s.attemptScore}>
                          {total(m)}
                          <span>/ {max(m)}</span>
                        </span>
                        <span className={s.attemptWeak}>
                          {m.weak_topics.length ? `Weak: ${m.weak_topics.map(skillName).join(", ")}` : "No weak topics"}
                        </span>
                      </>
                    ) : (
                      <span className={s.inProgress}>In progress</span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          )
        }
      </Loader>
    </>
  );
}
