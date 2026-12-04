import type { Metadata } from "next";
import { StaffGate } from "@/components/officer/shell";
import AppealsView from "./appeals-view";

export const metadata: Metadata = { title: "Appeals · Placement office · CampusSync" };

export default function AppealsPage() {
  return (
    <StaffGate>
      <AppealsView />
    </StaffGate>
  );
}
