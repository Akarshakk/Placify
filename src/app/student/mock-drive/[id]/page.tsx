import type { Metadata } from "next";
import { Suspense } from "react";
import { MeGate } from "@/components/student/shell";
import AttemptView from "./attempt-view";

export const metadata: Metadata = { title: "Mock drive · CampusSync" };

export default function MockAttemptPage() {
  return (
    <MeGate>
      <Suspense fallback={<p role="status">Loading…</p>}>
        <AttemptView />
      </Suspense>
    </MeGate>
  );
}
