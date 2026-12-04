"use client";
import Link from "next/link";
import { APTITUDE_TOPIC, skillName } from "@/components/student/labels";
import type { CompletedAttempt } from "@/components/student/types";
import { fmtDate, ui } from "@/components/student/ui";
import s from "../mock.module.css";

// Live reports (lib/engines/mock buildReport) carry perProblem / perQuestion; seeded history carries
// coding.problems and interview.byTopic instead. Both are read here; nothing is assumed beyond them.
type Loose = {
  rounds?: {
    aptitude?: { score: number; max: number; byTopic?: Record<string, number>; late?: boolean };
    coding?: { score: number; max: number; perProblem?: { title: string; passed: number; total: number; marks?: number; late?: boolean }[]; problems?: { title: string; passed: number; total: number }[] };
    interview?: {
      score: number; max: number; byTopic?: Record<string, number>;
      perQuestion?: { id: string; topic: string; question: string; score: number; marks: number; covered: string[]; missed: string[]; feedback: string }[];
    };
  };
  weakTopics?: string[];
  marksLost?: string[];
  summary?: string;
  skillScores?: Record<string, number>;
};

function Bars({ items }: { items: [string, number][] }) {
  return (
    <ul className={s.bars}>
      {items.map(([label, pct]) => (
        <li key={label}>
          <span>{label}</span>
          <span className={`${s.bar} ${pct < 60 ? s.barLow : ""}`} aria-hidden="true">
            <span style={{ width: `${Math.min(100, pct)}%` }} />
          </span>
          <span className={s.num}>{pct}%</span>
        </li>
      ))}
    </ul>
  );
}

export default function Report({ a }: { a: CompletedAttempt }) {
  const r = (a.report ?? {}) as Loose;
  const apt = r.rounds?.aptitude;
  const cod = r.rounds?.coding;
  const itv = r.rounds?.interview;
  const total = (a.aptitude_score ?? 0) + (a.coding_score ?? 0) + (a.interview_score ?? 0);
  const max = (a.aptitude_max ?? 0) + (a.coding_max ?? 0) + (a.interview_max ?? 0);
  const problems = cod?.perProblem ?? cod?.problems ?? [];
  const weak = r.weakTopics ?? a.weak_topics;

  return (
    <>
      <div className={s.reportHead}>
        <div>
          <p className={s.reportTotal}>
            <span>Total score</span>
            {total} of {max}
          </p>
          <p className={s.reportDate}>
            Completed {fmtDate(a.completed_at)}
          </p>
        </div>
        {r.summary && <p className={s.reportSummary}>{r.summary}</p>}
      </div>

      <div className={s.reportGrid}>
        <section className={s.reportCard}>
          <h3>Aptitude</h3>
          <p className={s.big}>
            {a.aptitude_score ?? apt?.score ?? 0}/{a.aptitude_max ?? apt?.max ?? 0}
          </p>
          {apt?.byTopic && <Bars items={Object.entries(apt.byTopic).map(([t, p]) => [APTITUDE_TOPIC[t] ?? t, p])} />}
          {apt?.late && <p className={ui.hint}>Submitted late.</p>}
        </section>
        <section className={s.reportCard}>
          <h3>Machine test</h3>
          <p className={s.big}>
            {a.coding_score ?? cod?.score ?? 0}/{a.coding_max ?? cod?.max ?? 0}
          </p>
          {problems.length > 0 ? (
            <Bars items={problems.map((p) => [p.title, p.total ? Math.round((100 * p.passed) / p.total) : 0])} />
          ) : (
            <p className={ui.hint}>No problems submitted.</p>
          )}
        </section>
        <section className={s.reportCard}>
          <h3>Interview</h3>
          <p className={s.big}>
            {a.interview_score ?? itv?.score ?? 0}/{a.interview_max ?? itv?.max ?? 0}
          </p>
          {itv?.perQuestion ? (
            <Bars items={itv.perQuestion.map((q) => [q.topic.replace(/-/g, " "), Math.round((100 * q.score) / 3)])} />
          ) : itv?.byTopic ? (
            <Bars items={Object.entries(itv.byTopic).map(([t, p]) => [skillName(t), p])} />
          ) : null}
        </section>
      </div>

      <div className={s.twoCol}>
        <section className={s.reportCard}>
          <h3>Weak topics</h3>
          {weak.length ? (
            <>
              <p className={`${s.lead} ${s.gap}`}>{weak.map(skillName).join(", ")}</p>
              <p className={ui.hint}>Scored below 60%. These feed into what your profile ranks for you to work on next.</p>
              <div className={`${ui.row} ${s.gap}`}>
                {weak.slice(0, 3).map((w) => (
                  <Link key={w} href={`/student/quiz/${w}`} className={`${ui.btn} ${ui.ghost} ${ui.small}`}>
                    {skillName(w)} quiz
                  </Link>
                ))}
              </div>
            </>
          ) : (
            <p className={`${s.lead} ${s.gap}`}>Nothing below 60%.</p>
          )}
        </section>
        <section className={s.reportCard}>
          <h3>Where you lost marks</h3>
          {r.marksLost?.length ? (
            <ul className={`${s.lost} ${s.gap}`}>
              {r.marksLost.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          ) : (
            <p className={`${ui.hint} ${s.gap}`}>This attempt has no per-mark breakdown.</p>
          )}
        </section>
      </div>

      {itv?.perQuestion && itv.perQuestion.length > 0 && (
        <section className={`${s.reportCard} ${s.gap}`}>
          <h3>Interview feedback</h3>
          <ul className={s.qa}>
            {itv.perQuestion.map((q) => (
              <li key={q.id}>
                <p className={s.qaQ}>{q.question}</p>
                <p className={s.qaMeta}>
                  {q.score}/3 · {q.marks} marks
                </p>
                <p className={s.gap}>{q.feedback}</p>
                {q.missed.length > 0 && <p className={ui.hint}>Missed: {q.missed.join("; ")}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {r.skillScores && Object.keys(r.skillScores).length > 0 && (
        <section className={`${s.reportCard} ${s.gap}`}>
          <h3>Scores recorded as evidence</h3>
          <p className={ui.hint}>Skills at 70% or more count towards verification on your profile.</p>
          <div className={s.gap}>
            <Bars items={Object.entries(r.skillScores).sort((x, y) => y[1] - x[1]).map(([k, p]) => [skillName(k), p])} />
          </div>
        </section>
      )}
    </>
  );
}
