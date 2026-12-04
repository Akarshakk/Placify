import Link from "next/link";
import s from "./brand.module.css";

/** CampusSync crest: a shield holding two sync arcs. */
export function CampusSyncMark({ size = 40, tone = "navy" }: { size?: number; tone?: "navy" | "light" | "ink" }) {
  const shieldFill = tone === "navy" ? "#0b1f3f" : tone === "ink" ? "#071428" : "none";
  const shieldStroke = tone === "light" ? "#ffffff" : shieldFill;
  const arc = tone === "light" ? "#ffffff" : "#e9d6a6";
  return (
    <svg width={size} height={size * 1.12} viewBox="0 0 44 49" fill="none" aria-hidden="true">
      <path
        d="M22 2.5l17.5 5.2v14.6c0 11-7.3 19.2-17.5 24.2C11.8 41.5 4.5 33.3 4.5 22.3V7.7L22 2.5z"
        fill={shieldFill}
        stroke={shieldStroke}
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <g stroke={arc} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M14.5 21.5a8 8 0 0 1 13.8-4.6" />
        <path d="M29.2 12.8v4.6h-4.6" />
        <path d="M29.5 25.5a8 8 0 0 1-13.8 4.6" />
        <path d="M14.8 34.2v-4.6h4.6" />
      </g>
      <circle cx="22" cy="23.5" r="2.2" fill="#b8903a" />
    </svg>
  );
}

export function Logo({ tone = "navy", sub = true }: { tone?: "navy" | "light"; sub?: boolean }) {
  return (
    <Link href="/" className={s.logo} aria-label="CampusSync home">
      <CampusSyncMark size={34} tone={tone} />
      <span>
        <span className={`${s.name} ${tone === "light" ? s.light : ""}`}>CampusSync</span>
        {sub && <span className={`${s.sub} ${tone === "light" ? s.lightSub : ""}`}>Placement intelligence</span>}
      </span>
    </Link>
  );
}
