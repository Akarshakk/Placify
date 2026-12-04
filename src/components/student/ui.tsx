import { useEffect, useRef } from "react";
import { Check } from "@/components/icons";
import s from "./ui.module.css";

/** Shared workspace classes: btn, primary, gold, ghost, textLink. */
export const ui = s;

export type PillState = "verified" | "claimed" | "expired" | "missing" | "eligible" | "ineligible" | "pending";

const LABEL: Record<PillState, string> = {
  verified: "Verified",
  claimed: "Claimed",
  expired: "Expired",
  missing: "Not on profile",
  eligible: "Eligible",
  ineligible: "Not eligible",
  pending: "Appeal pending",
};

export function StatePill({ state, label }: { state: PillState; label?: string }) {
  return (
    <span className={`${s.pill} ${s[state]}`}>
      {(state === "verified" || state === "eligible") && <Check size={12} />}
      {label ?? LABEL[state]}
    </span>
  );
}

/** Confidence 0..1 as a thin bar plus a percentage. */
export function Confidence({ value, state }: { value: number | null; state: string }) {
  const pct = Math.round((value ?? 0) * 100);
  return (
    <span className={s.conf}>
      <span className={s.track} aria-hidden="true">
        <span className={`${s.fill} ${s[`fill_${state}`] ?? ""}`} style={{ width: `${pct}%` }} />
      </span>
      <span className={s.pct}>{pct}%</span>
    </span>
  );
}

export function PageHeader({ title, lede, actions }: { title: string; lede?: string; actions?: React.ReactNode }) {
  return (
    <header className={s.header}>
      <div>
        <h1 className={s.title}>{title}</h1>
        {lede && <p className={s.lede}>{lede}</p>}
      </div>
      {actions && <div className={s.actions}>{actions}</div>}
    </header>
  );
}

const DATE = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
const DAY_MONTH = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
const WEEKDAY = new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata" });

export const fmtDate = (iso: string | null) => (iso ? DATE.format(new Date(iso)) : "–");
export const fmtDayMonth = (iso: string | null) => (iso ? DAY_MONTH.format(new Date(iso)) : "–");
export const fmtWeekday = (iso: string | null) => (iso ? WEEKDAY.format(new Date(iso)) : "Date to be announced");

/** Inline result of an action: error (red), info (gold) or success (green). */
export function Notice({ kind, children }: { kind: "alert" | "info" | "success"; children: React.ReactNode }) {
  return (
    <p className={s[kind]} role={kind === "alert" ? "alert" : "status"}>
      {children}
    </p>
  );
}

/** Loading / error / content switch for a useApi() result. */
export function Loader<T>({ q, children, label = "Loading…" }: {
  q: { data: T | null; error: { message: string } | null; loading: boolean; reload: () => void };
  children: (data: T) => React.ReactNode;
  label?: string;
}) {
  if (q.data) return <>{children(q.data)}</>;
  if (q.error)
    return (
      <div className={s.alert} role="alert">
        {q.error.message}{" "}
        <button type="button" className={s.textLink} onClick={q.reload}>
          Try again
        </button>
      </div>
    );
  return (
    <p className={s.muted} role="status">
      {label}
    </p>
  );
}

/**
 * Ref for a <dialog>. Closes it when the component's effects are torn down: Next keeps visited pages mounted but
 * hidden (React Activity), and a modal dialog left open on a hidden page would make the visible page inert.
 */
export function useDialog() {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    return () => d?.close();
  }, []);
  return ref;
}
