import type { Metadata } from "next";
import { StaffGate } from "@/components/officer/shell";
import StudentsView from "./students-view";

export const metadata: Metadata = { title: "Students · Placement office · CampusSync" };

export default function Page() {
  return (
    <StaffGate>
      <StudentsView />
    </StaffGate>
  );
}
