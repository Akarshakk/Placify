import type { Metadata } from "next";
import { StaffGate } from "@/components/officer/shell";
import DrivesView from "./drives-view";

export const metadata: Metadata = { title: "Drives · Placement office · CampusSync" };

export default function DrivesPage() {
  return (
    <StaffGate>
      <DrivesView />
    </StaffGate>
  );
}
