import type { Metadata } from "next";
import { MeGate } from "@/components/student/shell";
import TargetsView from "./targets-view";

export const metadata: Metadata = { title: "Target companies · Placify" };

export default function TargetsPage() {
  return (
    <MeGate>
      <TargetsView />
    </MeGate>
  );
}
