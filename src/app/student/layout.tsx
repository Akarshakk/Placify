import type { Metadata } from "next";
import StudentShell from "@/components/student/shell";

export const metadata: Metadata = { title: "Student workspace · CampusSync" };

export default function StudentLayout({ children }: LayoutProps<"/student">) {
  return <StudentShell>{children}</StudentShell>;
}
