import { getCollegeContext, ok, withHandler } from "@/lib/api";
import { match, requirementFromRole } from "@/lib/engines/matching";
import { pastHires, upcomingDriveJds } from "@/lib/placement";
import { loadSkills } from "@/lib/skill-views";
import { resolveRole } from "@/lib/student-role";

/**
 * Up to 8 target companies: upcoming drives for my role first, then other upcoming drives, then companies
 * that hired for my role here before; best score first within each group. Every item carries the full match.
 */
export const GET = withHandler(async (req: Request) => {
  const ctx = await getCollegeContext("student");
  const [role, skills, upcoming, hires] = await Promise.all([resolveRole(req, ctx), loadSkills(ctx.db, ctx.userId),
    upcomingDriveJds(ctx.db, ctx.collegeId), pastHires(ctx.collegeId)]);
  const seen = new Set(upcoming.map((d) => d.companyId));

  const items = upcoming.map((d) => ({
    tier: d.requirement.roleSlug === role ? 0 : 1,
    company: { id: d.companyId, name: d.company },
    drive: { id: d.driveId, title: d.title, date: d.driveDate, status: d.status },
    role: d.requirement.label,
    why: d.requirement.roleSlug === role ? `Upcoming ${d.requirement.label} drive` : `Upcoming drive (${d.requirement.label})`,
    match: match(skills, d.requirement),
  }));
  // Past hires for this role: one entry per company (its most recent JD for the role).
  const past = hires.filter((d) => d.requirement.roleSlug === role && d.hires > 0 && !seen.has(d.companyId))
    .sort((a, b) => (b.driveDate ?? "").localeCompare(a.driveDate ?? ""));
  for (const d of past) {
    if (seen.has(d.companyId)) continue;
    seen.add(d.companyId);
    items.push({ tier: 2, company: { id: d.companyId, name: d.company }, drive: { id: d.driveId, title: d.title, date: d.driveDate, status: d.status },
      role: d.requirement.label, why: `Hired ${d.hires} for ${d.requirement.label} here (${(d.driveDate ?? "").slice(0, 7)})`,
      match: match(skills, d.requirement.skills.length ? d.requirement : requirementFromRole(role)) });
  }
  items.sort((a, b) => a.tier - b.tier || b.match.score - a.match.score);
  return ok({ role, targets: items.slice(0, 8) });
});
