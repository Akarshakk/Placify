import type { Metadata } from "next";
import { StaffGate } from "@/components/officer/shell";
import OverviewView from "./overview-view";

export const metadata: Metadata = { title: "Overview · Placement office · CampusSync" };

export default function OfficerHome() {
  return (
    <StaffGate>
      <OverviewView />
    </StaffGate>
  );
}
