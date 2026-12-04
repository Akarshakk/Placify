import type { Metadata } from "next";
import { Suspense } from "react";
import { StaffGate } from "@/components/officer/shell";
import MarketView from "./market-view";

export const metadata: Metadata = { title: "Skill gaps · Placement office · CampusSync" };

export default function Page() {
  return (
    <StaffGate>
      <Suspense fallback={<p role="status">Loading…</p>}>
        <MarketView />
      </Suspense>
    </StaffGate>
  );
}
