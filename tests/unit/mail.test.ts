import { describe, expect, it } from "vitest";
import { fill, undeliverable } from "@/lib/engines/mail-text";

describe("mail helpers", () => {
  it("fills placeholders, HTML-escaped in bodies, raw in subjects; unknown → empty", () => {
    expect(fill("<p>Hi {{company}} {{nope}}</p>", { company: "A&B <x>" })).toBe("<p>Hi A&#38;B &#60;x&#62; </p>");
    expect(fill("{{company}} at {{college}}", { company: "A&B", college: "SIE" }, false)).toBe("A&B at SIE");
  });
  it("never delivers to reserved demo domains", () => {
    expect(["rahul@sie.demo", "x@y.invalid", "a@b.test", "c@example.com"].every(undeliverable)).toBe(true);
    expect(undeliverable("hr@acme.in")).toBe(false);
  });
});
