import type { Metadata } from "next";
import { Suspense } from "react";
import { StaffGate } from "@/components/officer/shell";
import AppealsView from "./appeals-view";

export const metadata: Metadata = { title: "Appeals · Placement office · CampusSync" };

export default function AppealsPage() {
  return (
    <StaffGate>
      <Suspense fallback={<p role="status">Loading…</p>}>
        <AppealsView />
      </Suspense>
    </StaffGate>
  );
}
