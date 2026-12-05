import { describe, expect, it } from "vitest";
import { buildIcs, freeSlots, istDay, pickSlot } from "@/lib/engines/calendar";

// 2027-01-04 is a Monday.
describe("calendar engine", () => {
  it("lists weekdays only, minus busy days", () => {
    const free = freeSlots("2027-01-03", new Set(["2027-01-05"]), 1);
    expect(free).toEqual(["2027-01-04", "2027-01-06", "2027-01-07", "2027-01-08"]);
  });
  it("picks the earliest free preference and avoids clashes", () => {
    const busy = new Set(["2027-01-06"]);
    expect(pickSlot(["2027-01-07", "2027-01-06"], busy, "2027-01-01").slot).toBe("2027-01-07");
    const r = pickSlot(["2027-01-06", "2027-01-09"], busy, "2027-01-01"); // busy + Saturday
    expect(r.preferred).toBe(false);
    expect(r.clashes).toEqual(["2027-01-06", "2027-01-09"]);
    expect(r.slot).toBe("2027-01-07"); // nearest free to 06; tie (05 vs 07) goes later
  });
  it("builds an all-day ICS event and reads days in IST", () => {
    const ics = buildIcs({ uid: "x@placify", day: "2027-01-07", summary: "Drive; Acme, Inc", now: new Date("2027-01-01T00:00:00Z") });
    expect(ics).toContain("DTSTART;VALUE=DATE:20270107\r\nDTEND;VALUE=DATE:20270108");
    expect(ics).toContain("SUMMARY:Drive\\; Acme\\, Inc");
    expect(istDay("2027-01-06T20:00:00Z")).toBe("2027-01-07");
  });
});
