import type { Metadata } from "next";
import { Suspense } from "react";
import { StaffGate } from "@/components/officer/shell";
import AuditView from "./audit-view";

export const metadata: Metadata = { title: "Audit log · Placement office · CampusSync" };

export default function Page() {
  return (
    <StaffGate>
      <Suspense fallback={<p role="status">Loading…</p>}>
        <AuditView />
      </Suspense>
    </StaffGate>
  );
}
