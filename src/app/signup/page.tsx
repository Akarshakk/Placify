import type { Metadata } from "next";
import AuthShell from "@/components/auth/auth-shell";
import SignupForm from "@/components/auth/signup-form";
import { PHOTOS } from "@/components/photos";

export const metadata: Metadata = { title: "Sign up · CampusSync" };

export default function SignupPage() {
  return (
    <AuthShell photo={PHOTOS.coding} caption="Link what you've built. Get ready before the drive.">
      <SignupForm />
    </AuthShell>
  );
}
