"use client";
// Every student of the college (a coordinator sees their department), filtered and paged on the server.
// A row opens the student: academics (with a "checked against college records" switch) and verified skills.
import { useEffect, useState } from "react";
import { api, errorText, useApi } from "@/components/api-client";
import { kit, SidePanel } from "@/components/officer/kit";
import type { StudentPage, StudentRow } from "@/components/officer/types";
import { CATEGORY_LABEL, roleName } from "@/components/student/labels";
import type { SkillGroups } from "@/components/student/types";
import { Loader, Notice, PageHeader, StatePill, ui } from "@/components/student/ui";

const BRANCHES = ["CSE", "IT", "DS", "EXTC", "MECH"];
const OUTCOME: Record<string, string> = {
  placed: "Placed",
  higher_studies: "Higher studies",
  entrepreneur: "Own venture",
  unplaced: "Not placed",
  competitive_exam: "Competitive exam",
};
const thisBatch = () => (new Date().getUTCMonth() >= 6 ? new Date().getUTCFullYear() + 1 : new Date().getUTCFullYear());

export default function StudentsView() {
  const final = thisBatch();
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const [batch, setBatch] = useState(String(final));
  const [branch, setBranch] = useState("");
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);

  // Wait for a pause in typing before searching.
  useEffect(() => {
    const t = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const params = new URLSearchParams({ page: String(page), page_size: "25" });
  if (term) params.set("q", term);
  if (batch) params.set("batch", batch);
  if (branch) params.set("branch", branch);
  const q = useApi<StudentPage>(`/api/officer/students?${params}`);
  const open = q.data?.items.find((x) => x.id === openId) ?? null;

  return (
    <>
      <PageHeader title="Students" lede="Filter by batch and branch, or search by name or roll number. Open a student to see their verified skills and check their academics." />
      <div className={kit.toolbar}>
        <div className={kit.filters}>
          <input
            type="search"
            className={kit.search}
            placeholder="Name or roll number"
            aria-label="Search students"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
          <select
            className={kit.select}
            aria-label="Batch"
            value={batch}
            onChange={(e) => {
              setBatch(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All batches</option>
            {[final + 1, final, final - 1, final - 2, final - 3].map((b) => (
              <option key={b} value={b}>
                {b} batch
              </option>
            ))}
          </select>
          <select
            className={kit.select}
            aria-label="Branch"
            value={branch}
            onChange={(e) => {
              setBranch(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All branches</option>
            {BRANCHES.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </div>
      </div>

      <Loader q={q} label="Loading students…">
        {(p) =>
          p.items.length === 0 ? (
            <div className={ui.empty}>
              <strong>No students match</strong>
              Try another batch or branch, or clear the search.
            </div>
          ) : (
            <>
              <div className={kit.tableWrap}>
                <table className={kit.table}>
                  <thead>
                    <tr>
                      <th>Roll no.</th>
                      <th>Name</th>
                      <th>Branch</th>
                      <th className={kit.num}>Batch</th>
                      <th className={kit.num}>CGPA</th>
                      <th className={kit.num}>Backlogs</th>
                      <th>Academics</th>
                      <th>Outcome</th>
                    </tr>
                  </thead>
                  <tbody>
                    {p.items.map((st) => (
                      <tr key={st.id} data-click aria-selected={st.id === openId} onClick={() => setOpenId(st.id)}>
                        <td className={kit.nowrap}>{st.roll_no ?? "–"}</td>
                        <td>
                          <button type="button" className={kit.rowLink} onClick={() => setOpenId(st.id)}>
                            {st.full_name}
                          </button>
                          {st.target_role && <span className={kit.sub}>Aiming for {roleName(st.target_role)}</span>}
                        </td>
                        <td>{st.branch ?? "–"}</td>
                        <td className={kit.num}>{st.batch ?? "–"}</td>
                        <td className={kit.num}>{st.cgpa ?? "–"}</td>
                        <td className={kit.num}>{st.active_backlogs ?? 0}</td>
                        <td>{st.academics_verified ? <StatePill state="verified" label="Checked" /> : <span className={kit.muted}>Not checked</span>}</td>
                        <td className={kit.nowrap}>
                          {st.outcome ? OUTCOME[st.outcome] ?? st.outcome : <span className={kit.muted}>–</span>}
                          {st.outcome === "placed" && st.ctc_lpa ? <span className={kit.sub}>₹{st.ctc_lpa} LPA</span> : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className={kit.foot}>
                <span>
                  {((p.page - 1) * p.page_size + 1).toLocaleString("en-IN")}–{Math.min(p.page * p.page_size, p.total).toLocaleString("en-IN")} of{" "}
                  {p.total.toLocaleString("en-IN")} students
                </span>
                <div className={kit.pager}>
                  <button type="button" className={`${ui.btn} ${ui.ghost} ${ui.small}`} disabled={p.page <= 1 || q.loading} onClick={() => setPage(p.page - 1)}>
                    Previous
                  </button>
                  <button type="button" className={`${ui.btn} ${ui.ghost} ${ui.small}`} disabled={p.page >= p.pages || q.loading} onClick={() => setPage(p.page + 1)}>
                    Next
                  </button>
                </div>
              </div>
            </>
          )
        }
      </Loader>

      <SidePanel open={!!open} onClose={() => setOpenId(null)} kicker={open ? [open.roll_no, open.branch, open.batch].filter(Boolean).join(", ") : ""} title={open?.full_name ?? ""}>
        {open && <StudentDetail key={open.id} st={open} onChange={q.reload} />}
      </SidePanel>
    </>
  );
}

function StudentDetail({ st, onChange }: { st: StudentRow; onChange: () => void }) {
  const skills = useApi<SkillGroups>(`/api/officer/students/${st.id}/skills`);
  const [checked, setChecked] = useState(!!st.academics_verified);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle() {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/officer/students/${st.id}/academics-verify`, { method: "PATCH", body: { verified: !checked } });
      setChecked(!checked);
      onChange();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <dl className={kit.facts}>
        <dt>CGPA</dt>
        <dd>{st.cgpa ?? "–"}</dd>
        <dt>Active backlogs</dt>
        <dd>{st.active_backlogs ?? 0}</dd>
        <dt>Aiming for</dt>
        <dd>{st.target_role ? roleName(st.target_role) : "Not set"}</dd>
        <dt>Outcome</dt>
        <dd>
          {st.outcome ? OUTCOME[st.outcome] ?? st.outcome : "–"}
          {st.outcome === "placed" && st.ctc_lpa ? `, ₹${st.ctc_lpa} LPA` : ""}
        </dd>
      </dl>

      <div className={kit.decide} style={{ marginTop: 18 }}>
        <p>
          {checked ? (
            <>
              <StatePill state="verified" label="Academics checked" /> <span className={kit.muted}>against college records</span>
            </>
          ) : (
            <span className={kit.muted}>CGPA, backlogs and 10th/12th marks are as the student entered them.</span>
          )}
        </p>
        <div className={kit.decideRow}>
          <button type="button" className={`${ui.btn} ${checked ? ui.ghost : ui.primary} ${ui.small}`} onClick={toggle} disabled={busy}>
            {busy ? "Saving…" : checked ? "Mark as not checked" : "Mark academics as checked"}
          </button>
        </div>
        {error && <Notice kind="alert">{error}</Notice>}
      </div>

      <h3 className={kit.panelSub}>Skills</h3>
      <Loader q={skills} label="Loading skills…">
        {(g) =>
          g.groups.length === 0 ? (
            <p className={kit.muted}>No skills on the profile yet.</p>
          ) : (
            <>
              <p className={kit.muted} style={{ fontSize: 14 }}>
                {g.counts.verified} verified, {g.counts.claimed} claimed without proof, {g.counts.expired} with proof that is too old.
              </p>
              {g.groups.map((grp) => (
                <div key={grp.category} style={{ marginTop: 14 }}>
                  <p style={{ fontSize: 13, fontWeight: 600, color: "var(--muted)", marginBottom: 6 }}>{CATEGORY_LABEL[grp.category] ?? grp.category}</p>
                  <div className={ui.row} style={{ gap: 6 }}>
                    {grp.skills.map((k) => (
                      <StatePill key={k.slug} state={k.state} label={k.name} />
                    ))}
                  </div>
                </div>
              ))}
            </>
          )
        }
      </Loader>
    </>
  );
}
