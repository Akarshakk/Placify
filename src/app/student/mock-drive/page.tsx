import type { Metadata } from "next";
import { MeGate } from "@/components/student/shell";
import MockListView from "./mock-list-view";

export const metadata: Metadata = { title: "Mock drive · CampusSync" };

export default function MockDrivePage() {
  return (
    <MeGate>
      <MockListView />
    </MeGate>
  );
}
