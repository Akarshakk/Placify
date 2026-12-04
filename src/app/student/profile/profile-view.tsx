"use client";
import { useState } from "react";
import { api, ApiError, errorText } from "@/components/api-client";
import { ROLES } from "@/components/student/labels";
import { useMe } from "@/components/student/shell";
import type { Student } from "@/components/student/types";
import { Notice, PageHeader, ui } from "@/components/student/ui";
import { BRANCHES } from "@/types/roles";
import s from "./profile.module.css";

// Same rule as PUT /api/students/me/profile: once on file, these are corrected by the T&P officer only.
const ACADEMIC = ["roll_no", "branch", "batch", "pct_10", "pct_12", "cgpa", "active_backlogs", "past_backlogs"] as const;
type Form = {
  full_name: string; dob: string; roll_no: string; branch: string; batch: string; pct_10: string; pct_12: string; cgpa: string;
  active_backlogs: string; past_backlogs: string; target_role: string; gender: string; category: string; fairness_consent: boolean;
};

const str = (v: unknown) => (v === null || v === undefined ? "" : String(v));
const fromStudent = (st: Student | null | undefined, name: string): Form => ({
  full_name: st?.full_name ?? name, dob: str(st?.dob), roll_no: str(st?.roll_no), branch: str(st?.branch), batch: str(st?.batch),
  pct_10: str(st?.pct_10), pct_12: str(st?.pct_12), cgpa: str(st?.cgpa), active_backlogs: str(st?.active_backlogs ?? 0),
  past_backlogs: str(st?.past_backlogs ?? 0), target_role: st?.target_role ?? "", gender: st?.gender ?? "", category: st?.category ?? "",
  fairness_consent: st?.fairness_consent ?? false,
});

export default function ProfileView() {
  const { me, reloadMe } = useMe();
  const st = me.student;
  const [f, setF] = useState<Form>(() => fromStudent(st, me.profile.full_name ?? ""));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "alert" | "success" | "info"; text: string } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<string[]>([]);
  const locked = new Set<string>(st ? ACADEMIC.filter((k) => st[k] !== null && st[k] !== undefined) : []);

  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setF((x) => ({ ...x, [k]: e.target.type === "checkbox" ? (e.target as HTMLInputElement).checked : e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    setFieldErrors([]);
    try {
      const body = {
        full_name: f.full_name.trim(), dob: f.dob, roll_no: f.roll_no.trim(), branch: f.branch, batch: Number(f.batch),
        pct_10: Number(f.pct_10), pct_12: Number(f.pct_12), cgpa: Number(f.cgpa),
        active_backlogs: Number(f.active_backlogs), past_backlogs: Number(f.past_backlogs), target_role: f.target_role,
        fairness: f.fairness_consent
          ? { gender: f.gender || null, category: f.category || null, fairness_consent: true }
          : { fairness_consent: false },
      };
      const r = await api<{ parent_consent_required: boolean }>("/api/students/me/profile", { method: "PUT", body });
      setMsg({
        kind: "success",
        text: r.parent_consent_required ? "Saved. You're under 18, so a parent or guardian also needs to consent." : "Profile saved.",
      });
      reloadMe();
    } catch (err) {
      setMsg({ kind: "alert", text: errorText(err) });
      // 409 names the academic fields already on file (zod issues are already in the message).
      const locked = err instanceof ApiError ? (err.details as { locked?: string[] } | undefined)?.locked : undefined;
      if (locked?.length) setFieldErrors([`Already on file: ${locked.join(", ")}`]);
    } finally {
      setBusy(false);
    }
  }

  const field = (k: keyof Form, label: string, input: React.ReactNode, hint?: string) => (
    <div className={ui.field}>
      <label className={ui.label} htmlFor={k}>
        {label}
      </label>
      {input}
      {locked.has(k) ? <p className={ui.hint}>On file. Ask your T&amp;P officer to correct it.</p> : hint && <p className={ui.hint}>{hint}</p>}
    </div>
  );
  const text = (k: keyof Form, type = "text", extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <input id={k} className={ui.input} type={type} value={f[k] as string} onChange={set(k)} readOnly={locked.has(k)} required {...extra} />
  );

  return (
    <>
      <PageHeader
        title="Profile"
        lede="Drives check your eligibility against these details. Your college confirms your academic record, so once it's on file only the T&P officer can change it."
      />
      <form className={s.form} onSubmit={submit}>
        {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
        {fieldErrors.length > 0 && (
          <ul className={s.errors}>
            {fieldErrors.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        )}

        <fieldset className={ui.panel}>
          <legend className={ui.panelTitle}>About you</legend>
          <div className={s.grid}>
            {field("full_name", "Full name", text("full_name", "text", { minLength: 2, autoComplete: "name" }))}
            {field("dob", "Date of birth", text("dob", "date"))}
            {field(
              "target_role",
              "Target role",
              <select id="target_role" className={ui.input} value={f.target_role} onChange={set("target_role")} required>
                <option value="">Choose a role</option>
                {ROLES.map((r) => (
                  <option key={r.slug} value={r.slug}>
                    {r.name}
                  </option>
                ))}
              </select>,
              "Skills, gaps and mock drives are ranked for this role.",
            )}
          </div>
        </fieldset>

        <fieldset className={ui.panel}>
          <legend className={ui.panelTitle}>Academic record</legend>
          <div className={s.grid}>
            {field("roll_no", "Roll number", text("roll_no"))}
            {field(
              "branch",
              "Branch",
              <select id="branch" className={ui.input} value={f.branch} onChange={set("branch")} disabled={locked.has("branch")} required>
                <option value="">Choose</option>
                {BRANCHES.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>,
            )}
            {field("batch", "Batch (graduation year)", text("batch", "number", { min: 2024, max: 2030 }))}
            {field("cgpa", "CGPA", text("cgpa", "number", { min: 0, max: 10, step: "0.01" }))}
            {field("pct_10", "Class 10 %", text("pct_10", "number", { min: 0, max: 100, step: "0.01" }))}
            {field("pct_12", "Class 12 %", text("pct_12", "number", { min: 0, max: 100, step: "0.01" }))}
            {field("active_backlogs", "Active backlogs", text("active_backlogs", "number", { min: 0, step: 1 }))}
            {field("past_backlogs", "Total backlogs (including cleared)", text("past_backlogs", "number", { min: 0, step: 1 }))}
          </div>
        </fieldset>

        <fieldset className={ui.panel}>
          <legend className={ui.panelTitle}>Fairness data (optional)</legend>
          <p className={s.note}>
            Used only to check that shortlists treat groups fairly. Never used to rank you and never shown to recruiters. Untick to delete it.
          </p>
          <label className={s.check}>
            <input type="checkbox" checked={f.fairness_consent} onChange={set("fairness_consent")} />I consent to sharing my gender and category for
            fairness checks
          </label>
          {f.fairness_consent && (
            <div className={s.grid}>
              {field(
                "gender",
                "Gender",
                <select id="gender" className={ui.input} value={f.gender} onChange={set("gender")}>
                  <option value="">Prefer not to say</option>
                  <option value="F">Female</option>
                  <option value="M">Male</option>
                  <option value="O">Other</option>
                </select>,
              )}
              {field(
                "category",
                "Category",
                <select id="category" className={ui.input} value={f.category} onChange={set("category")}>
                  <option value="">Prefer not to say</option>
                  {["GEN", "OBC", "SC", "ST", "EWS"].map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>,
              )}
            </div>
          )}
        </fieldset>

        <div>
          <button type="submit" className={`${ui.btn} ${ui.primary}`} disabled={busy}>
            {busy ? "Saving…" : "Save profile"}
          </button>
        </div>
      </form>
    </>
  );
}
