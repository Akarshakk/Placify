// Display names for values the API returns as slugs. Skill and role names come from the same taxonomy files
// the backend loads (data/*.json), so a slug always maps to the backend's own name.
import rolesJson from "../../../data/roles.json";
import skillsJson from "../../../data/skills.json";

export const ROLES = (rolesJson as { slug: string; name: string }[]).map(({ slug, name }) => ({ slug, name }));
export const SKILLS = (skillsJson as { slug: string; name: string; category: string }[]).map(({ slug, name, category }) => ({ slug, name, category }));

const roleNames = new Map(ROLES.map((r) => [r.slug, r.name]));
const skillNames = new Map(SKILLS.map((s) => [s.slug, s.name]));
export const roleName = (slug: string | null | undefined) => (slug ? roleNames.get(slug) ?? slug : "–");
export const skillName = (slug: string) => skillNames.get(slug) ?? slug.replace(/-/g, " ");

export const CATEGORY_LABEL: Record<string, string> = {
  backend: "Backend",
  frontend: "Frontend",
  dsa: "Data structures and algorithms",
  cloud_devops: "Cloud and DevOps",
  data_ml: "Data and ML",
  core_cs: "Core CS",
  soft: "Soft skills",
};

/** app_stage enum order (0001_core.sql), minus the side exits. */
export const STAGES = ["applied", "shortlisted", "test", "interview", "offer"] as const;
export const STAGE_LABEL: Record<string, string> = {
  applied: "Applied",
  shortlisted: "Shortlisted",
  test: "Test",
  interview: "Interview",
  offer: "Offer",
  rejected: "Not selected",
  withdrawn: "Withdrawn",
};

export const SOURCE_LABEL: Record<string, string> = {
  github: "GitHub",
  leetcode: "LeetCode",
  codeforces: "Codeforces",
  credly: "Credly",
  coursera: "Coursera",
  linkedin: "LinkedIn",
  resume: "Resume",
  manual: "Uploads",
};

export const EVIDENCE_LABEL: Record<string, string> = {
  repo: "GitHub repository",
  leetcode: "LeetCode",
  codeforces: "Codeforces",
  badge: "Credly badge",
  cert: "Coursera certificate",
  linkedin: "LinkedIn import",
  resume: "Resume import",
  upload: "Upload",
  mentor: "Mentor sign-off",
  mock: "Mock drive",
  quiz: "Skill quiz",
};

export const APTITUDE_TOPIC: Record<string, string> = { quant: "Quantitative", logical: "Logical reasoning", verbal: "Verbal" };

export const initials = (name: string | null | undefined) =>
  (name ?? "?")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
