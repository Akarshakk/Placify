import type { Metadata } from "next";
import { MeGate } from "@/components/student/shell";
import LearningPathView from "./learning-path-view";

export const metadata: Metadata = { title: "Learning path · Placify" };

export default function LearningPathPage() {
  return (
    <MeGate>
      <LearningPathView />
    </MeGate>
  );
}
