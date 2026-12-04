import type { Metadata } from "next";
import { Suspense } from "react";
import { StaffGate } from "@/components/officer/shell";
import DriveView from "./drive-view";

export const metadata: Metadata = { title: "Drive · Placement office · CampusSync" };

export default function DrivePage() {
  return (
    <StaffGate>
      <Suspense fallback={<p role="status">Loading…</p>}>
        <DriveView />
      </Suspense>
    </StaffGate>
  );
}
