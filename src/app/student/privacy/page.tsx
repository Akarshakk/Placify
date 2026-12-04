import type { Metadata } from "next";
import { MeGate } from "@/components/student/shell";
import PrivacyView from "./privacy-view";

export const metadata: Metadata = { title: "Privacy and consent · CampusSync" };

export default function PrivacyPage() {
  return (
    <MeGate>
      <PrivacyView />
    </MeGate>
  );
}
