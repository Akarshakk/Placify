import type { Metadata } from "next";
import { Suspense } from "react";
import { StaffGate } from "@/components/officer/shell";
import FairnessView from "./fairness-view";

export const metadata: Metadata = { title: "Fairness · Placement office · Placify" };

export default function Page() {
  return (
    <StaffGate>
      <Suspense fallback={<p role="status">Loading…</p>}>
        <FairnessView />
      </Suspense>
    </StaffGate>
  );
}
