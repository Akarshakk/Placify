"use client";
import Link from "next/link";
import { useState } from "react";
import { useApi } from "@/components/api-client";
import { External } from "@/components/icons";
import { EVIDENCE_LABEL, ROLES } from "@/components/student/labels";
import { useMe } from "@/components/student/shell";
import type { Gap, Match, Target } from "@/components/student/types";
import { fmtWeekday, Loader, PageHeader, StatePill, ui } from "@/components/student/ui";
import s from "./targets.module.css";

const TIER: Record<number, string> = { 0: "Upcoming drive for this role", 1: "Other upcoming drive", 2: "Hired for this role here before" };

export default function TargetsView() {
  const { me } = useMe();
  const [role, setRole] = useState(me.student?.target_role ?? "");
  const qs = role ? `?role=${encodeURIComponent(role)}` : "";
  const gap = useApi<Gap>(`/api/students/me/gap${qs}`);
  const targets = useApi<{ role: string; targets: Target[] }>(`/api/students/me/targets${qs}`);

  return (
    <>
      <PageHeader
        title="Target companies"
        lede="How your verified skills line up with a role and with the companies hiring for it here. Only Verified skills count towards a match."
        actions={
          <div className={s.rolePick}>
            <label htmlFor="role" className={ui.label}>
              Role
            </label>
            <select id="role" className={ui.input} value={role || gap.data?.role || ""} onChange={(e) => setRole(e.target.value)}>
              {ROLES.map((r) => (
                <option key={r.slug} value={r.slug}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>
        }
      />

      <section className={s.gap} aria-labelledby="gap-title">
        <Loader q={gap} label="Working out your skill gap…">
          {(g) => (
            <>
              <div className={s.gapHead}>
                <div>
                  <h2 id="gap-title" className={ui.panelTitle}>
                    Your gap for {g.label}
                  </h2>
                  <p className={s.explain}>{g.explanation}</p>
                </div>
                <Score value={g.score} />
              </div>
              <GapColumns m={g} />
            </>
          )}
        </Loader>
      </section>

      <h2 className={s.sectionTitle}>Companies to aim for</h2>
      <Loader q={targets} label="Finding companies…">
        {({ targets: list }) =>
          list.length === 0 ? (
            <div className={ui.empty}>
              <strong>No companies to suggest yet</strong>
              There are no upcoming drives or past hires for this role at your college.
            </div>
          ) : (
            <ul className={s.targets}>
              {list.map((t) => (
                <li key={`${t.company.id}-${t.drive.id}`} className={s.target}>
                  <div className={s.targetHead}>
                    <div>
                      <p className={s.tier}>{TIER[t.tier] ?? t.why}</p>
                      <h3 className={s.company}>{t.company.name}</h3>
                      <p className={s.meta}>
                        {t.role} · {t.why}
                        {t.tier < 2 && t.drive.date ? ` · ${fmtWeekday(t.drive.date)}` : ""}
                      </p>
                    </div>
                    <Score value={t.match.score} small />
                  </div>
                  <p className={s.explain}>{t.match.explanation}</p>
                  <details className={s.details}>
                    <summary>Skill by skill</summary>
                    <GapColumns m={t.match} />
                  </details>
                  {t.tier < 2 && (
                    <Link href="/student/drives" className={`${ui.textLink} ${s.driveLink}`}>
                      See this drive
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          )
        }
      </Loader>
    </>
  );
}

/** Match as a plain bar with its percentage, no oversized figure. */
function Score({ value, small }: { value: number; small?: boolean }) {
  const pct = Math.round(value);
  return (
    <div className={`${s.score} ${small ? s.scoreSmall : ""}`}>
      <span className={s.scoreLabel}>
        <strong>{pct}%</strong> match
      </span>
      <span className={s.scoreTrack} aria-hidden="true">
        <span style={{ width: `${pct}%` }} />
      </span>
    </div>
  );
}

function GapColumns({ m }: { m: Match }) {
  return (
    <div className={s.cols}>
      <div>
        <h4 className={s.colTitle}>Proven ({m.matched.length})</h4>
        <ul className={s.skillList}>
          {m.matched.map((k) => (
            <li key={k.slug}>
              <span className={s.skillName}>
                {k.name}
                {k.required && <span className={s.must}>must-have</span>}
              </span>
              {k.topEvidence && (
                <span className={s.evidence}>
                  {k.topEvidence.url ? (
                    <a href={k.topEvidence.url} target="_blank" rel="noreferrer">
                      {k.topEvidence.title ?? EVIDENCE_LABEL[k.topEvidence.type]} <External size={12} />
                    </a>
                  ) : (
                    k.topEvidence.title ?? EVIDENCE_LABEL[k.topEvidence.type]
                  )}
                </span>
              )}
            </li>
          ))}
          {m.matched.length === 0 && <li className={s.none}>None yet</li>}
        </ul>
      </div>
      <div>
        <h4 className={s.colTitle}>Unproven ({m.unproven.length})</h4>
        <ul className={s.skillList}>
          {m.unproven.map((k) => (
            <li key={k.slug}>
              <span className={s.skillName}>
                {k.name}
                {k.required && <span className={s.must}>must-have</span>}
              </span>
              {k.state && <StatePill state={k.state} />}
            </li>
          ))}
          {m.unproven.length === 0 && <li className={s.none}>Nothing waiting on proof</li>}
        </ul>
      </div>
      <div>
        <h4 className={s.colTitle}>Missing ({m.missing.length})</h4>
        <ul className={s.skillList}>
          {m.missing.map((k) => (
            <li key={k.slug}>
              <span className={s.skillName}>
                {k.name}
                {k.required && <span className={s.must}>must-have</span>}
              </span>
              <Link href={`/student/quiz/${k.slug}`} className={s.quizLink}>
                Quiz
              </Link>
            </li>
          ))}
          {m.missing.length === 0 && <li className={s.none}>Nothing missing</li>}
        </ul>
      </div>
    </div>
  );
}
