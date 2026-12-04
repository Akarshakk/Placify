import type { Metadata } from "next";
import { Suspense } from "react";
import { StaffGate } from "@/components/officer/shell";
import CompaniesView from "./companies-view";

export const metadata: Metadata = { title: "Companies and JDs · Placement office · CampusSync" };

export default function Page() {
  return (
    <StaffGate>
      <Suspense fallback={<p role="status">Loading…</p>}>
        <CompaniesView />
      </Suspense>
    </StaffGate>
  );
}
