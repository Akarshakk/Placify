"use client";
// Shared officer pieces: the side panel, status tabs, score bars, and plain-English rule text.
import { useEffect, type ReactNode } from "react";
import { Close } from "@/components/icons";
import { skillName } from "@/components/student/labels";
import { useDialog } from "@/components/student/ui";
import type { Clause, Rule } from "./types";
import s from "./kit.module.css";

export const kit = s;

/** Right-hand detail panel. Opens while `open` is true; Escape, the backdrop's close and ✕ call onClose. */
export function SidePanel({ open, onClose, kicker, title, children, wide }: {
  open: boolean; onClose: () => void; kicker?: string; title: ReactNode; children: ReactNode; wide?: boolean;
}) {
  const ref = useDialog();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open, ref]);
  return (
    <dialog ref={ref} className={`${s.panel} ${wide ? s.panelWide : ""}`} onClose={onClose} aria-labelledby="panel-title">
      {open && (
        <div className={s.panelBody}>
          <div className={s.panelHead}>
            <p className={s.kicker}>{kicker ?? ""}</p>
            <button type="button" className={s.close} onClick={() => ref.current?.close()} aria-label="Close">
              <Close size={20} />
            </button>
          </div>
          <h2 id="panel-title" className={s.panelTitle}>
            {title}
          </h2>
          {children}
        </div>
      )}
    </dialog>
  );
}

/** Segmented status filter. */
export function Tabs<T extends string>({ value, options, onChange, label }: {
  value: T; options: { value: T; label: string; count?: number }[]; onChange: (v: T) => void; label: string;
}) {
  return (
    <div className={s.tabs} role="tablist" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={o.value === value}
          className={o.value === value ? s.tabOn : s.tab}
          onClick={() => onChange(o.value)}
        >
          {o.label}
          {o.count !== undefined && <span className={s.tabCount}>{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

/** Score 0..100 as a short bar plus the number. */
export function ScoreBar({ score }: { score: number | null | undefined }) {
  if (score === null || score === undefined) return <span className={s.muted}>–</span>;
  const tone = score >= 70 ? s.barHigh : score >= 45 ? s.barMid : s.barLow;
  return (
    <span className={s.score}>
      <span className={s.bar} aria-hidden="true">
        <span className={tone} style={{ width: `${Math.max(2, Math.min(100, score))}%` }} />
      </span>
      <span className={s.scoreNum}>{Math.round(score)}</span>
    </span>
  );
}

export const AGENT_LABEL: Record<string, string> = {
  "shortlist-agent": "Shortlisting agent",
  "risk-agent": "Risk agent",
  "fairness-agent": "Fairness agent",
  "eligibility-agent": "Eligibility agent",
  "scheduler-agent": "Scheduling agent",
};

export const DRIVE_STATUS: Record<string, string> = {
  draft: "Draft",
  scheduled: "Scheduled",
  published: "Open",
  open: "Open",
  completed: "Closed",
};

/* ---------- eligibility rules in plain English ---------- */

export const FIELD_LABEL: Record<string, string> = {
  cgpa: "CGPA",
  active_backlogs: "Active backlogs",
  past_backlogs: "Past backlogs",
  pct_10: "10th %",
  pct_12: "12th %",
  branch: "Branch",
  batch: "Batch",
};
export const OP_LABEL: Record<string, string> = {
  ">=": "at least",
  "<=": "at most",
  ">": "above",
  "<": "below",
  "==": "is",
  "!=": "is not",
  in: "is one of",
  not_in: "is not one of",
};

export const isRule = (c: Clause | Rule): c is Rule => "all" in c || "any" in c;

export function clauseText(c: Clause | Rule): string {
  if (isRule(c)) {
    const parts = (c.all ?? c.any ?? []).map(clauseText);
    return `${c.all ? "all of" : "any of"}: ${parts.join("; ")}`;
  }
  if ("field" in c) {
    const v = Array.isArray(c.value) ? c.value.join(", ") : String(c.value);
    if (c.field === "active_backlogs" && c.op === "==" && Number(c.value) === 0) return "No active backlogs";
    return `${FIELD_LABEL[c.field] ?? c.field} ${OP_LABEL[c.op] ?? c.op} ${v}`;
  }
  if ("skill" in c) return `${skillName(c.skill)} verified${c.minConfidence ? ` (confidence ${Math.round(c.minConfidence * 100)}%+)` : ""}`;
  return `Match score ${c.roleMatch.minScore}+ for ${c.roleMatch.role ?? "the JD"}`;
}

/** Top-level clauses of a rule, with how they combine. */
export function ruleLines(rule: Rule): { mode: "all" | "any"; lines: string[] } {
  if (rule.all) return { mode: "all", lines: rule.all.map(clauseText) };
  return { mode: "any", lines: (rule.any ?? []).map(clauseText) };
}
