// Calendar: free weekday slots, clash-checked slot picking (scheduler agent), and a tiny .ics builder. Pure.
// Dates are calendar days ("YYYY-MM-DD", IST campus days); a drive occupies its whole day.

export type CalendarEvent = { id: string; kind: "drive" | "round" | "workshop" | "invite_hold" | "holiday"; title: string; date: string; ref?: string };

const DAY = 86_400_000;
/** "YYYY-MM-DD" of a Date/ISO string in IST (campus time), so a 10:00 IST drive is that day, not the UTC day before. */
export const istDay = (d: Date | string) => new Date(new Date(d).getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10);
const weekday = (day: string) => { const w = new Date(`${day}T00:00:00Z`).getUTCDay(); return w !== 0 && w !== 6; };
const addDays = (day: string, n: number) => new Date(new Date(`${day}T00:00:00Z`).getTime() + n * DAY).toISOString().slice(0, 10);

/** Weekdays from the day after `today` for `weeks` weeks, minus busy days (drives, workshops, held invite slots, holidays). */
export function freeSlots(today: string, busy: Set<string>, weeks = 10): string[] {
  const out: string[] = [];
  for (let i = 1; i <= weeks * 7; i++) {
    const d = addDays(today, i);
    if (weekday(d) && !busy.has(d)) out.push(d);
  }
  return out;
}

/**
 * Scheduler: the earliest preferred day that is a free weekday; if all clash, the free day nearest to the first
 * preference (ties → later, so we never move a company earlier than it asked). `alternatives` = up to 3 other free days.
 */
export function pickSlot(preferred: string[], busy: Set<string>, today: string, weeks = 10) {
  const free = freeSlots(today, busy, weeks);
  const ok = [...preferred].sort().filter((d) => free.includes(d));
  const clashes = preferred.filter((d) => !free.includes(d));
  if (ok.length) return { slot: ok[0], preferred: true, clashes, alternatives: [...ok.slice(1), ...free.filter((d) => !ok.includes(d))].slice(0, 3) };
  if (!free.length) return { slot: null, preferred: false, clashes, alternatives: [] };
  const target = new Date(`${[...preferred].sort()[0] ?? free[0]}T00:00:00Z`).getTime();
  const dist = (d: string) => Math.abs(new Date(`${d}T00:00:00Z`).getTime() - target);
  const nearest = [...free].sort((a, b) => dist(a) - dist(b) || b.localeCompare(a))[0];
  return { slot: nearest, preferred: false, clashes, alternatives: free.filter((d) => d !== nearest).sort((a, b) => dist(a) - dist(b)).slice(0, 3) };
}

const icsText = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, "\\n");
const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
/** One all-day VEVENT (RFC 5545). Lines are CRLF; long lines are not folded (kept under 75 chars by callers in practice). */
export function buildIcs(e: { uid: string; day: string; summary: string; description?: string; location?: string; now?: Date }) {
  const d = e.day.replace(/-/g, "");
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Placify//Placement//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    "BEGIN:VEVENT", `UID:${e.uid}`, `DTSTAMP:${stamp(e.now ?? new Date())}`, `DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${addDays(e.day, 1).replace(/-/g, "")}`,
    `SUMMARY:${icsText(e.summary)}`, ...(e.description ? [`DESCRIPTION:${icsText(e.description)}`] : []), ...(e.location ? [`LOCATION:${icsText(e.location)}`] : []),
    "END:VEVENT", "END:VCALENDAR", "",
  ].join("\r\n");
}
