import type { Metadata } from "next";
import { StaffGate } from "@/components/officer/shell";
import EvidenceView from "./evidence-view";

export const metadata: Metadata = { title: "Evidence checks · Placement office · CampusSync" };

export default function Page() {
  return (
    <StaffGate>
      <EvidenceView />
    </StaffGate>
  );
}
