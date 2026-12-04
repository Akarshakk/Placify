import type { Metadata } from "next";
import { Suspense } from "react";
import AuthShell from "@/components/auth/auth-shell";
import LoginForm from "@/components/auth/login-form";
import { PHOTOS } from "@/components/photos";

export const metadata: Metadata = { title: "Log in · CampusSync" };

export default function LoginPage() {
  return (
    <AuthShell photo={PHOTOS.friends} caption="Every skill backed by proof. Every decision backed by a reason.">
      <Suspense>
        <LoginForm />
      </Suspense>
    </AuthShell>
  );
}
