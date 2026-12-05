import { describe, expect, it } from "vitest";
import { frozen } from "@/lib/engines/demo-freeze";

describe("DEMO_FREEZE allowlist", () => {
  it("allows the scripted demo actions and reads", () => {
    for (const [m, p] of [["GET", "/api/officer/drives/x/rules"], ["POST", "/api/students/me/sources/github/verify"], ["PATCH", "/api/students/me/sources/github"],
      ["POST", "/api/students/me/appeals"], ["POST", "/api/approvals/x/decide"], ["POST", "/api/officer/drives/x/propose-shortlist"], ["POST", "/api/students/me/mock/x/complete"],
      ["POST", "/api/officer/jds"], ["GET", "/api/cron/expire"]]) expect(frozen(m, p), `${m} ${p}`).toBe(false);
  });
  it("blocks writes that could break the demo state", () => {
    for (const [m, p] of [["POST", "/api/officer/drives/x/rules"], ["POST", "/api/officer/drives/x/evaluate"], ["PUT", "/api/students/me/profile"],
      ["DELETE", "/api/students/me/sources/github"], ["POST", "/api/auth/signup"], ["POST", "/api/officer/applications/x/offer"], ["PATCH", "/api/officer/drives/x"],
      ["DELETE", "/api/students/me/skills/sql"], ["POST", "/api/admin/users/invite"]]) expect(frozen(m, p), `${m} ${p}`).toBe(true);
  });
});
