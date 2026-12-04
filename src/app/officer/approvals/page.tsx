import type { Metadata } from "next";
import { StaffGate } from "@/components/officer/shell";
import ApprovalsView from "./approvals-view";

export const metadata: Metadata = { title: "Approvals · Placement office · CampusSync" };

export default function ApprovalsPage() {
  return (
    <StaffGate>
      <ApprovalsView />
    </StaffGate>
  );
}
