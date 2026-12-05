"use client";
// What the placement office has done for this student, so officer actions show up on the student's side:
// their mentor, workshops planned for skills they still need, and whether their academics were checked.
import Link from "next/link";
import { useApi } from "@/components/api-client";
import { fmtDate, ui } from "./ui";
import s from "./from-office.module.css";

type Support = {
  mentor: { name: string | null; role: string } | null;
  academicsVerified: boolean;
  workshops: { id: string; title: string; date: string; skill: { slug: string; name: string } | null }[];
};

export default function FromOffice() {
  const q = useApi<Support>("/api/students/me/support");
  const d = q.data;
  if (!d) return null;
  return (
    <section className={s.strip} aria-label="From your placement office">
      <div className={s.item}>
        <span className={s.label}>Mentor</span>
        <span className={s.value}>{d.mentor?.name ?? "Not assigned yet"}</span>
      </div>
      <div className={s.item}>
        <span className={s.label}>Academics</span>
        <span className={s.value}>
          {d.academicsVerified ? (
            "Checked by your college"
          ) : (
            <>
              Not checked yet{" "}
              <Link href="/student/profile" className={ui.textLink}>
                Review
              </Link>
            </>
          )}
        </span>
      </div>
      <div className={s.item}>
        <span className={s.label}>Workshops for you</span>
        {d.workshops.length ? (
          <ul className={s.workshops}>
            {d.workshops.slice(0, 3).map((w) => (
              <li key={w.id}>
                <span className={s.value}>{w.title}</span>
                <span className={s.meta}>
                  {fmtDate(w.date)}
                  {w.skill ? `, ${w.skill.name}` : ""}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <span className={s.meta}>None planned for skills you still need.</span>
        )}
      </div>
    </section>
  );
}
