import type { Metadata } from "next";
import { Suspense } from "react";
import { StaffGate } from "@/components/officer/shell";
import ReportsView from "./reports-view";

export const metadata: Metadata = { title: "Reports · Placement office · CampusSync" };

export default function Page() {
  return (
    <StaffGate>
      <Suspense fallback={<p role="status">Loading…</p>}>
        <ReportsView />
      </Suspense>
    </StaffGate>
  );
}
