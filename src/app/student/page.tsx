import type { Metadata } from "next";
import { MeGate } from "@/components/student/shell";
import Overview from "./overview-view";

export const metadata: Metadata = { title: "Overview · CampusSync" };

export default function StudentOverviewPage() {
  return (
    <MeGate>
      <Overview />
    </MeGate>
  );
}
