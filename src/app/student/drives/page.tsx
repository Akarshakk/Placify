import type { Metadata } from "next";
import { MeGate } from "@/components/student/shell";
import DrivesView from "./drives-view";

export const metadata: Metadata = { title: "Drives · CampusSync" };

export default function DrivesPage() {
  return (
    <MeGate>
      <DrivesView />
    </MeGate>
  );
}
