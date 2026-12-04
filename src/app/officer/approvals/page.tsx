import type { Metadata } from "next";
import { Suspense } from "react";
import { StaffGate } from "@/components/officer/shell";
import ApprovalsView from "./approvals-view";

export const metadata: Metadata = { title: "Approvals · Placement office · CampusSync" };

export default function ApprovalsPage() {
  return (
    <StaffGate>
      <Suspense fallback={<p role="status">Loading…</p>}>
        <ApprovalsView />
      </Suspense>
    </StaffGate>
  );
}
