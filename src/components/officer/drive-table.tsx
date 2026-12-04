"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { fmtDayMonth } from "@/components/student/ui";
import { DRIVE_STATUS, kit } from "./kit";
import type { DriveRow } from "./types";

/** Drives with their date, status and eligible → applied → shortlisted → offers funnel. Rows open the drive. */
export function DriveTable({ drives, loading }: { drives: DriveRow[]; loading?: boolean }) {
  const router = useRouter();
  if (loading) return <p className={kit.muted}>Loading drives…</p>;
  return (
    <div className={kit.tableWrap}>
      <table className={kit.table}>
        <thead>
          <tr>
            <th>Date</th>
            <th>Drive</th>
            <th>Status</th>
            <th className={kit.num}>Eligible</th>
            <th className={kit.num}>Applied</th>
            <th className={kit.num}>Shortlisted</th>
            <th className={kit.num}>Offers</th>
          </tr>
        </thead>
        <tbody>
          {drives.map((d) => (
            <tr key={d.id} data-click onClick={() => router.push(`/officer/drives/${d.id}`)}>
              <td className={kit.nowrap}>{fmtDayMonth(d.drive_date)}</td>
              <td>
                <Link href={`/officer/drives/${d.id}`} className={kit.rowLink} onClick={(e) => e.stopPropagation()}>
                  {d.jds?.role ?? d.title}
                </Link>
                <span className={kit.sub}>
                  {d.companies?.name ?? "–"}
                  {d.jds?.ctc_lpa ? `, ₹${d.jds.ctc_lpa} LPA` : ""}
                </span>
              </td>
              <td>
                <span className={`${kit.status} ${kit[`status_${d.status}`] ?? ""}`}>{DRIVE_STATUS[d.status ?? ""] ?? d.status}</span>
              </td>
              <td className={kit.num}>{d.counts.eligible}</td>
              <td className={kit.num}>{d.counts.applied}</td>
              <td className={kit.num}>{d.counts.shortlisted}</td>
              <td className={kit.num}>{d.counts.offers}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

