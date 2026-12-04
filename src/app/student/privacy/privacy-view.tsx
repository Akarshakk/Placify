"use client";
import Link from "next/link";
import { useState } from "react";
import { api, errorText, useApi } from "@/components/api-client";
import { SOURCE_LABEL } from "@/components/student/labels";
import type { Drive, Privacy } from "@/components/student/types";
import { fmtDate, Loader, Notice, PageHeader, ui } from "@/components/student/ui";
import s from "./privacy.module.css";

export default function PrivacyView() {
  const q = useApi<Privacy>("/api/students/me/privacy");
  const drives = useApi<Drive[]>("/api/students/me/drives");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ kind: "alert" | "success"; text: string } | null>(null);

  async function setShare(companyId: string, name: string, granted: boolean) {
    setBusy(companyId);
    setMsg(null);
    try {
      const row = await api<{ company_id: string; granted: boolean; updated_at: string; company: string }>(
        `/api/students/me/share-consents/${companyId}`,
        { method: "PUT", body: { granted } },
      );
      // Show the saved state at once; the reload below then refreshes everything else (profile views).
      q.setData((d) =>
        d && {
          ...d,
          shareConsents: [
            ...d.shareConsents.filter((c) => c.companyId !== row.company_id),
            { companyId: row.company_id, company: row.company, granted: row.granted, updatedAt: row.updated_at },
          ],
        },
      );
      setMsg({ kind: "success", text: granted ? `${name} can now see your profile (once your college approves their recruiters).` : `${name} can no longer see your profile.` });
      q.reload();
    } catch (e) {
      setMsg({ kind: "alert", text: errorText(e) });
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <PageHeader
        title="Privacy and consent"
        lede="What we store about you, why, who has looked at your profile, and which companies may see it. Every change here is logged."
      />
      <Loader q={q} label="Loading your privacy settings…">
        {(p) => {
          // Companies you can decide about: ones with drives you can see, plus any you've already decided on.
          const companies = new Map<string, string>();
          for (const d of drives.data ?? []) if (d.company) companies.set(d.company.id, d.company.name);
          for (const c of p.shareConsents) companies.set(c.companyId, c.company ?? companies.get(c.companyId) ?? "Company");
          const granted = new Map(p.shareConsents.map((c) => [c.companyId, c]));
          return (
            <div className={s.layout}>
              <section className={ui.panel} aria-labelledby="share-title">
                <h2 id="share-title" className={ui.panelTitle}>
                  Companies that may see your profile
                </h2>
                <p className={s.lede}>A recruiter sees your profile only if you say yes to their company and your college has approved them.</p>
                {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
                {companies.size === 0 ? (
                  <p className={ui.muted}>No companies yet. Companies appear here when they run a drive at your college.</p>
                ) : (
                  <ul className={s.list}>
                    {[...companies].map(([id, name]) => {
                      const c = granted.get(id);
                      return (
                        <li key={id}>
                          <div>
                            <p className={s.name}>{name}</p>
                            <p className={s.sub}>{c ? `${c.granted ? "Allowed" : "Not allowed"} since ${fmtDate(c.updatedAt)}` : "You haven't decided yet"}</p>
                          </div>
                          <label className={s.switch}>
                            <input
                              type="checkbox"
                              role="switch"
                              checked={!!c?.granted}
                              disabled={busy === id}
                              onChange={(e) => setShare(id, name, e.target.checked)}
                            />
                            <span>{c?.granted ? "Allowed" : "Off"}</span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>

              <section className={ui.panel} aria-labelledby="views-title">
                <h2 id="views-title" className={ui.panelTitle}>
                  Who viewed your profile
                </h2>
                {p.profileViews.length === 0 ? (
                  <p className={`${ui.muted} ${s.lede}`}>No recruiter has viewed your profile yet.</p>
                ) : (
                  <ul className={s.list}>
                    {p.profileViews.map((v, i) => (
                      <li key={v.viewedAt + i}>
                        <p className={s.name}>{v.company ?? "A recruiter"}</p>
                        <p className={s.sub}>{fmtDate(v.viewedAt)}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className={ui.panel} aria-labelledby="src-title">
                <h2 id="src-title" className={ui.panelTitle}>
                  Data sources
                </h2>
                <p className={s.lede}>
                  Turn consent off for a source on the{" "}
                  <Link href="/student/sources" className={ui.textLink}>
                    Evidence
                  </Link>{" "}
                  page and we delete everything collected from it.
                </p>
                {p.sources.length === 0 ? (
                  <p className={ui.muted}>Nothing connected.</p>
                ) : (
                  <ul className={s.list}>
                    {p.sources.map((src) => (
                      <li key={src.type}>
                        <div>
                          <p className={s.name}>
                            {SOURCE_LABEL[src.type] ?? src.type}
                            {src.handle ? ` · ${src.handle}` : ""}
                          </p>
                          <p className={s.sub}>
                            {src.consent_on
                              ? `Consent given ${fmtDate(src.consent_granted_at)}${src.last_synced ? ` · last read ${fmtDate(src.last_synced)}` : ""}`
                              : `Consent withdrawn ${fmtDate(src.revoked_at)}`}
                          </p>
                        </div>
                        <span className={src.consent_on ? s.on : s.off}>{src.consent_on ? "On" : "Off"}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className={`${ui.panel} ${s.wide}`} aria-labelledby="store-title">
                <h2 id="store-title" className={ui.panelTitle}>
                  What we store and why
                </h2>
                <dl className={s.store}>
                  {p.whatWeStore.map((w) => (
                    <div key={w.category}>
                      <dt>{w.category}</dt>
                      <dd>
                        <p className={s.data}>{w.data}</p>
                        <p>{w.why}</p>
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            </div>
          );
        }}
      </Loader>
    </>
  );
}
