import type { Metadata } from "next";
import { Suspense } from "react";
import { StaffGate } from "@/components/officer/shell";
import EvidenceView from "./evidence-view";

export const metadata: Metadata = { title: "Evidence checks · Placement office · CampusSync" };

export default function Page() {
  return (
    <StaffGate>
      <Suspense fallback={<p role="status">Loading…</p>}>
        <EvidenceView />
      </Suspense>
    </StaffGate>
  );
}
