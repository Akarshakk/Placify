import type { Metadata } from "next";
import { MeGate } from "@/components/student/shell";
import SourcesView from "./sources-view";

export const metadata: Metadata = { title: "Evidence · CampusSync" };

export default function SourcesPage() {
  return (
    <MeGate>
      <SourcesView />
    </MeGate>
  );
}
