import type { Metadata } from "next";
import { MeGate } from "@/components/student/shell";
import ProfileView from "./profile-view";

export const metadata: Metadata = { title: "Profile · Placify" };

export default function ProfilePage() {
  return (
    <MeGate>
      <ProfileView />
    </MeGate>
  );
}
