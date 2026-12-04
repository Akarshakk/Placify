import type { Metadata } from "next";
import { MeGate } from "@/components/student/shell";
import TargetsView from "./targets-view";

export const metadata: Metadata = { title: "Target companies · CampusSync" };

export default function TargetsPage() {
  return (
    <MeGate>
      <TargetsView />
    </MeGate>
  );
}
