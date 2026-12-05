"use client";
// Skill gaps: what this season's employers ask for vs. how many students in the batch have it verified.
// The scan suggests workshops; a scheduled workshop records the "before" and shows its effect as students verify.
// Learning-path progress sits alongside: where students get stuck is the other half of the gap.
import { useEffect, useRef, useState } from "react";
import { api, errorText, useApi } from "@/components/api-client";
import { Plus } from "@/components/icons";
import { kit } from "@/components/officer/kit";
import { useStaff } from "@/components/officer/shell";
import type { MarketScan, PathSummary, Workshop } from "@/components/officer/types";
import { SKILLS } from "@/components/student/labels";
import { fmtDate, Loader, Notice, PageHeader, ui } from "@/components/student/ui";
import x from "@/components/officer/insights.module.css";

const thisBatch = () => (new Date().getUTCMonth() >= 6 ? new Date().getUTCFullYear() + 1 : new Date().getUTCFullYear());
const ALERT_GAP = 25;

export default function MarketView() {
  const final = thisBatch();
  const [batch, setBatch] = useState(final);
  const [scan, setScan] = useState<MarketScan | null>(null);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [plan, setPlan] = useState<{ skill: string; title: string } | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const workshops = useApi<Workshop[]>("/api/officer/workshops");
  const paths = useApi<PathSummary>(`/api/officer/paths/summary?batch=${batch}`);

  async function run() {
    setScanning(true);
    setError(null);
    try {
      setScan(await api<MarketScan>("/api/officer/market/scan", { method: "POST", body: { batch } }));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setScanning(false);
    }
  }

  const rows = scan ? (showAll ? scan.skills : scan.skills.slice(0, 15)) : [];

  return (
    <>
      <PageHeader
        title="Skill gaps"
        lede="Compare what this season's employers ask for with how many students in a batch can prove it. Close the biggest gaps with a workshop, then watch the share of students without the skill go down."
      />
      <div className={kit.toolbar}>
        <div className={kit.filters}>
          <select
            className={kit.select}
            aria-label="Batch"
            value={batch}
            onChange={(e) => {
              setBatch(Number(e.target.value));
              setScan(null);
            }}
          >
            {[final + 1, final, final - 1].map((b) => (
              <option key={b} value={b}>
                {b} batch
              </option>
            ))}
          </select>
          <button type="button" className={`${ui.btn} ${ui.primary}`} onClick={run} disabled={scanning}>
            {scanning ? "Comparing…" : scan ? "Run the comparison again" : `Compare demand with the ${batch} batch`}
          </button>
        </div>
      </div>
      {error && <Notice kind="alert">{error}</Notice>}

      {!scan && !scanning && !error && (
        <div className={ui.empty}>
          <strong>See where the {batch} batch falls short</strong>
          The comparison reads this season&apos;s job descriptions and market trends, checks each skill against students&apos; verified skills, and flags any
          skill where demand is {ALERT_GAP} points or more ahead. Big gaps also notify the placement office.
        </div>
      )}

      {scan && (
        <section>
          <p className={x.summary}>
            <strong>{scan.cohort.toLocaleString("en-IN")} students</strong> in {scan.scope}, compared with {scan.seasonJds} job description
            {scan.seasonJds === 1 ? "" : "s"} this season. <strong>{scan.alerts}</strong> skill{scan.alerts === 1 ? " has" : "s have"} a gap of {ALERT_GAP}{" "}
            points or more.
          </p>
          <div className={kit.tableWrap}>
            <table className={kit.table}>
              <thead>
                <tr>
                  <th>Skill</th>
                  <th style={{ width: "34%" }}>Demand vs verified in the batch</th>
                  <th className={kit.num}>Gap</th>
                  <th className={kit.num}>Students without it</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.skill}>
                    <td>
                      <span className={kit.primaryCell}>{r.name}</span>
                      {r.rising && <span className={kit.sub}>Demand rising</span>}
                    </td>
                    <td>
                      <GapBar demand={r.demandPct} supply={r.supplyPct} />
                    </td>
                    <td className={`${kit.num} ${r.gap >= ALERT_GAP ? x.gapHigh : ""}`}>{r.gap > 0 ? `${Math.round(r.gap)} pts` : "–"}</td>
                    <td className={kit.num}>{r.studentsAffected.toLocaleString("en-IN")}</td>
                    <td className={kit.num}>
                      {r.gap >= ALERT_GAP && (
                        <button type="button" className={`${ui.btn} ${ui.ghost} ${ui.small}`} onClick={() => setPlan({ skill: r.skill, title: `${r.name} workshop, ${batch} batch` })}>
                          Plan a workshop
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className={kit.foot}>
            <span className={x.legend}>
              <i className={x.keyDemand} /> Share of demand <i className={x.keySupply} /> Students with it verified
            </span>
            {scan.skills.length > 15 && (
              <button type="button" className={ui.textLink} onClick={() => setShowAll((v) => !v)}>
                {showAll ? "Show the top 15" : `Show all ${scan.skills.length} skills`}
              </button>
            )}
          </div>
          <p className={kit.note}>How it&apos;s worked out: {scan.method}.</p>
        </section>
      )}

      <section className={kit.section} aria-labelledby="ws-title">
        <div className={kit.sectionHead}>
          <h2 id="ws-title" className={kit.h2}>
            Workshops
          </h2>
          <button type="button" className={`${ui.btn} ${ui.ghost} ${ui.small}`} onClick={() => setPlan({ skill: SKILLS[0].slug, title: "" })}>
            <Plus size={14} /> Plan a workshop
          </button>
        </div>
        {saved && !plan && (
          <div style={{ marginBottom: 14 }}>
            <Notice kind="success">{saved}</Notice>
          </div>
        )}
        {plan && (
          <WorkshopForm
            key={plan.skill + plan.title}
            initial={plan}
            batch={batch}
            onCancel={() => setPlan(null)}
            onSaved={(n) => {
              setPlan(null);
              setSaved(`Workshop saved. ${n} student${n === 1 ? "" : "s"} without the skill ${n === 1 ? "was" : "were"} told about it.`);
              workshops.reload();
            }}
          />
        )}
        <Loader q={workshops} label="Loading workshops…">
          {(ws) =>
            ws.length === 0 ? (
              <div className={ui.empty}>
                <strong>No workshops yet</strong>
                Plan one from a skill with a big gap above. We note how many students lacked the skill on the day you plan it, so you can see the change
                afterwards.
              </div>
            ) : (
              <div className={kit.tableWrap}>
                <table className={kit.table}>
                  <thead>
                    <tr>
                      <th>Workshop</th>
                      <th>Date</th>
                      <th>For</th>
                      <th>Students without the skill</th>
                      <th className={kit.num}>Change</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ws.map((w) => (
                      <tr key={w.id}>
                        <td>
                          <span className={kit.primaryCell}>{w.title}</span>
                          <span className={kit.sub}>{w.skill?.name ?? "–"}</span>
                        </td>
                        <td className={kit.nowrap}>{fmtDate(w.date)}</td>
                        <td className={kit.nowrap}>{[w.batch ? `${w.batch} batch` : null, w.branch].filter(Boolean).join(", ") || "–"}</td>
                        <td className={kit.nowrap}>
                          {w.before_pct ?? "–"}% before, {w.after_pct ?? "–"}% {w.after_source === "live" ? "now" : "after"}
                        </td>
                        <td className={`${kit.num} ${w.delta && w.delta > 0 ? x.better : ""}`}>
                          {w.delta === null ? "–" : w.delta > 0 ? `${w.delta} pts better` : w.delta < 0 ? `${-w.delta} pts worse` : "No change yet"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          }
        </Loader>
      </section>

      <section className={kit.section} aria-labelledby="paths-title">
        <div className={kit.sectionHead}>
          <h2 id="paths-title" className={kit.h2}>
            Learning paths, {batch} batch
          </h2>
        </div>
        <Loader q={paths} label="Loading learning paths…">
          {(p) => <PathsCard p={p} />}
        </Loader>
      </section>
    </>
  );
}

function GapBar({ demand, supply }: { demand: number; supply: number }) {
  const d = Math.max(0, Math.min(100, demand));
  const s = Math.max(0, Math.min(100, supply));
  return (
    <span className={x.gapBar} title={`Demand ${Math.round(d)}%, verified ${Math.round(s)}%`}>
      <span className={x.gapTrack}>
        <span className={x.gapSupply} style={{ width: `${s}%` }} />
        <span className={x.gapDemand} style={{ left: `${d}%` }} />
      </span>
      <span className={x.gapNums}>
        {Math.round(d)}% vs {Math.round(s)}%
      </span>
    </span>
  );
}

function WorkshopForm({ initial, batch, onCancel, onSaved }: { initial: { skill: string; title: string }; batch: number; onCancel: () => void; onSaved: (notified: number) => void }) {
  const { me } = useStaff();
  const [skill, setSkill] = useState(initial.skill);
  const [title, setTitle] = useState(initial.title);
  const [date, setDate] = useState("");
  const [branch, setBranch] = useState(me.role === "dept_coord" ? me.profile.dept ?? "" : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    ref.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    ref.current?.querySelector<HTMLInputElement>('input[type="date"]')?.focus({ preventScroll: true });
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ notified?: number }>("/api/officer/workshops", { method: "POST", body: { skill, title: title.trim(), date, batch, branch: branch || null } });
      onSaved(r.notified ?? 0);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <form ref={ref} className={`${kit.card} ${x.formCard}`} onSubmit={save}>
      <div className={kit.inlineForm}>
        <label className={kit.field}>
          Skill
          <select className={kit.select} value={skill} onChange={(e) => setSkill(e.target.value)}>
            {SKILLS.map((k) => (
              <option key={k.slug} value={k.slug}>
                {k.name}
              </option>
            ))}
          </select>
        </label>
        <label className={kit.field} style={{ flex: "1 1 260px" }}>
          Title
          <input className={kit.inlineInput} value={title} onChange={(e) => setTitle(e.target.value)} required minLength={3} maxLength={120} />
        </label>
        <label className={kit.field}>
          Date
          <input className={kit.inlineInput} type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </label>
        <label className={kit.field}>
          Branch
          <select className={kit.select} value={branch} onChange={(e) => setBranch(e.target.value)} disabled={me.role === "dept_coord"}>
            <option value="">All branches</option>
            {["CSE", "IT", "DS", "EXTC", "MECH"].map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className={kit.note}>For the {batch} batch. Saving records how many of these students lack the skill today, so the change shows up later.</p>
      {error && <Notice kind="alert">{error}</Notice>}
      <div className={ui.row} style={{ marginTop: 12 }}>
        <button type="submit" className={`${ui.btn} ${ui.primary}`} disabled={busy || !date || title.trim().length < 3}>
          {busy ? "Saving…" : "Save workshop"}
        </button>
        <button type="button" className={`${ui.btn} ${ui.ghost}`} onClick={onCancel} disabled={busy}>
          Cancel
        </button>
      </div>
    </form>
  );
}

const BUCKETS: { key: keyof PathSummary["distribution"]; label: string }[] = [
  { key: "0-25", label: "Under a quarter done" },
  { key: "25-50", label: "Up to half" },
  { key: "50-75", label: "Up to three quarters" },
  { key: "75-100", label: "Nearly done" },
  { key: "completed", label: "Finished" },
];

function PathsCard({ p }: { p: PathSummary }) {
  if (!p.withPath)
    return (
      <div className={ui.empty}>
        <strong>No learning paths yet</strong>
        Students get a path from their Learning path page once they pick a target role.
      </div>
    );
  return (
    <div className={`${kit.card} ${x.paths}`}>
      <div>
        <p className={x.summary} style={{ marginTop: 0 }}>
          <strong>
            {p.withPath.toLocaleString("en-IN")} of {p.students.toLocaleString("en-IN")}
          </strong>{" "}
          students have a learning path. On average they are <strong>{p.avgCompletionPct}%</strong> through it.
        </p>
        <span className={x.stack} aria-hidden="true">
          {BUCKETS.map((b, i) => (
            <span key={b.key} className={x[`stack${i}`]} style={{ flexGrow: p.distribution[b.key] }} />
          ))}
        </span>
        <ul className={x.stackKey}>
          {BUCKETS.map((b, i) => (
            <li key={b.key}>
              <i className={x[`stack${i}`]} />
              {b.label} <strong>{p.distribution[b.key]}</strong>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <p className={kit.groupLabel}>Where students are stuck</p>
        {p.stuckSkills.length ? (
          <ol className={x.stuck}>
            {p.stuckSkills.slice(0, 6).map((k) => (
              <li key={k.slug}>
                <span>{k.name}</span>
                <strong>{k.students}</strong>
              </li>
            ))}
          </ol>
        ) : (
          <p className={kit.muted}>Nobody is stuck on a skill right now.</p>
        )}
      </div>
    </div>
  );
}
