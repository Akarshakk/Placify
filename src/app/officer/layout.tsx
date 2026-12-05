import type { Metadata } from "next";
import OfficerShell from "@/components/officer/shell";

export const metadata: Metadata = { title: "Placement office · Placify" };

export default function OfficerLayout({ children }: LayoutProps<"/officer">) {
  return <OfficerShell>{children}</OfficerShell>;
}
