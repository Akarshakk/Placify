"use client";
// Which batch × branch groups fit a JD, and the best-matching students. Analytics only: shortlists go through Approvals.
import { useApi } from "@/components/api-client";
import { Loader } from "@/components/student/ui";
import { kit, ScoreBar } from "./kit";
import type { BatchMatch } from "./types";

export default function BatchFit({ jdId }: { jdId: string }) {
  const q = useApi<BatchMatch>(`/api/officer/jds/${jdId}/batch-match`);
  return (
    <Loader q={q} label="Matching every current student against the JD…">
      {(m) => (
        <>
          <p className={kit.lead}>
            How well each group of current, unplaced students matches {m.jd.company ? `${m.jd.company}'s` : "this"} {m.jd.role} job description. A strong fit
            scores 70 or more.
          </p>
          <div className={kit.tableWrap} style={{ marginTop: 14 }}>
            <table className={kit.table}>
              <thead>
                <tr>
                  <th>Group</th>
                  <th className={kit.num}>Students</th>
                  <th className={kit.num}>Strong fit</th>
                  <th>Average match</th>
                  <th>Most often missing</th>
                </tr>
              </thead>
              <tbody>
                {m.groups.map((g) => (
                  <tr key={`${g.batch}-${g.branch}`}>
                    <td className={kit.nowrap}>
                      {g.branch ?? "–"}, {g.batch ?? "–"}
                    </td>
                    <td className={kit.num}>{g.students}</td>
                    <td className={kit.num}>{g.strongFit}</td>
                    <td>
                      <ScoreBar score={g.avgScore} />
                    </td>
                    <td>
                      <span className={kit.clamp} style={{ fontSize: 13 }}>
                        {g.topMissing
                          .slice(0, 3)
                          .map((t) => t.skill)
                          .join(", ") || "–"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3 className={kit.panelSub}>Best-matching students</h3>
          <ul className={kit.pick}>
            {m.topStudents.slice(0, 10).map(({ student, match }) => (
              <li key={student.id}>
                <label style={{ cursor: "default" }}>
                  <span />
                  <span className={kit.pickName}>
                    {student.full_name}
                    <span className={kit.muted}>
                      , {[student.branch, student.batch, student.cgpa ? `CGPA ${student.cgpa}` : null].filter(Boolean).join(", ")}
                    </span>
                  </span>
                  <ScoreBar score={match.score} />
                </label>
              </li>
            ))}
          </ul>
          <p className={kit.note}>{m.note} To shortlist, open a drive for this JD and propose a shortlist from its applicants.</p>
        </>
      )}
    </Loader>
  );
}
