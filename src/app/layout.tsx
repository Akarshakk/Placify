import type { Metadata } from "next";
import { Bricolage_Grotesque, Hanken_Grotesk, Newsreader } from "next/font/google";
import "./globals.css";

// Site type: Bricolage Grotesque for headings, Hanken Grotesk for text (see --font-display / --font-body).
// The CampusSync wordmark keeps Canela, with Newsreader as its fallback (--font-brand).
const display = Bricolage_Grotesque({ variable: "--l-display", subsets: ["latin"], weight: ["400", "500", "600"] });
const body = Hanken_Grotesk({ variable: "--l-body", subsets: ["latin"], weight: ["400", "500", "600"] });
const serifFallback = Newsreader({ variable: "--font-serif-fallback", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "CampusSync: verified skills, explainable placements",
  description:
    "CampusSync turns student evidence into a verified skill profile and runs eligibility, drives and shortlists, with a T&P officer approving every decision that affects a student.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" data-scroll-behavior="smooth" className={`${display.variable} ${body.variable} ${serifFallback.variable}`}>
      <body>{children}</body>
    </html>
  );
}
