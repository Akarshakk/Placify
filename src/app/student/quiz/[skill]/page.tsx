import type { Metadata } from "next";
import { Suspense } from "react";
import { MeGate } from "@/components/student/shell";
import QuizView from "./quiz-view";

export const metadata: Metadata = { title: "Skill quiz · CampusSync" };

export default function QuizPage() {
  return (
    <MeGate>
      <Suspense fallback={<p role="status">Loading…</p>}>
        <QuizView />
      </Suspense>
    </MeGate>
  );
}
