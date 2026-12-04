import type { Metadata } from "next";
import { Libre_Franklin, Newsreader } from "next/font/google";
import "./globals.css";

// Brand faces are Canela (headings) and GT America Standard (text); see globals.css.
// These two free faces are only fallbacks for machines where the licensed fonts aren't available.
const serifFallback = Newsreader({ variable: "--font-serif-fallback", subsets: ["latin"] });
const sansFallback = Libre_Franklin({ variable: "--font-sans-fallback", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "CampusSync: verified skills, explainable placements",
  description:
    "CampusSync turns student evidence into a verified skill profile and runs eligibility, drives and shortlists, with a T&P officer approving every decision that affects a student.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" data-scroll-behavior="smooth" className={`${serifFallback.variable} ${sansFallback.variable}`}>
      <body>{children}</body>
    </html>
  );
}
