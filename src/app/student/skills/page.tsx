import type { Metadata } from "next";
import { MeGate } from "@/components/student/shell";
import SkillsView from "./skills-view";

export const metadata: Metadata = { title: "Skill profile · CampusSync" };

export default function SkillsPage() {
  return (
    <MeGate>
      <SkillsView />
    </MeGate>
  );
}
